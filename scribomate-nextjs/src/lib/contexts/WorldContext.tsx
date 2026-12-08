'use client';

/**
 * WorldContext - World data context for Next.js
 *
 * Manages world and entity data from cnt_worlds and cnt_entities tables.
 * Provides world-level operations separate from book-level operations.
 *
 * @since Entity Schema Refactoring
 */

import React, {
  createContext,
  useContext,
  useState,
  useCallback,
  useMemo,
  ReactNode,
  useEffect,
} from 'react';
import { useAuth } from './AuthContext';
import { apiClient } from '@/lib/services/api.client';
import { logger } from '@/lib/logging';
import type { World, Entity, EntityType } from '@/types/ScribomateBookData';
import type { WorldLore } from '@/types/world-lore.types';

// Re-export types for convenience
export type { World, Entity, EntityType } from '@/types/ScribomateBookData';
export type { WorldLore } from '@/types/world-lore.types';

// Context type
interface WorldContextType {
  // World state
  worlds: World[];
  currentWorld: World | null;
  isLoadingWorlds: boolean;
  worldError: string | null;

  // Entity state
  entities: Entity[];
  isLoadingEntities: boolean;
  entityError: string | null;

  // WorldLore state
  worldLore: WorldLore | null;
  isLoadingWorldLore: boolean;

  // World operations
  loadWorlds: () => Promise<void>;
  loadWorld: (worldId: string) => Promise<World | null>;
  createWorld: (name?: string) => Promise<World>;
  updateWorld: (worldId: string, updates: Partial<World>) => Promise<World>;
  deleteWorld: (worldId: string) => Promise<void>;
  setCurrentWorld: (world: World | null) => void;

  // Entity operations
  loadEntities: (worldId: string) => Promise<void>;
  loadEntitiesByType: (worldId: string, type: EntityType) => Promise<Entity[]>;
  createEntity: (worldId: string, entityType: EntityType, name: string, data?: Record<string, unknown>) => Promise<Entity>;
  updateEntity: (entityId: string, updates: Partial<Entity>) => Promise<Entity>;
  deleteEntity: (entityId: string) => Promise<void>;
  getEntitiesByType: (type: EntityType) => Entity[];

  // WorldLore operations
  loadWorldLore: (worldId: string) => Promise<WorldLore | null>;
  setWorldLore: (lore: WorldLore | null) => void;
}

const WorldContext = createContext<WorldContextType | undefined>(undefined);

export const WorldProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { isAuthenticated } = useAuth();

  // World state
  const [worlds, setWorlds] = useState<World[]>([]);
  const [currentWorld, setCurrentWorld] = useState<World | null>(null);
  const [isLoadingWorlds, setIsLoadingWorlds] = useState(false);
  const [worldError, setWorldError] = useState<string | null>(null);

  // Entity state
  const [entities, setEntities] = useState<Entity[]>([]);
  const [isLoadingEntities, setIsLoadingEntities] = useState(false);
  const [entityError, setEntityError] = useState<string | null>(null);

  // WorldLore state
  const [worldLore, setWorldLoreState] = useState<WorldLore | null>(null);
  const [isLoadingWorldLore, setIsLoadingWorldLore] = useState(false);

  /**
   * Load all worlds for the current user
   */
  const loadWorlds = useCallback(async (): Promise<void> => {
    if (!isAuthenticated) return;

    setIsLoadingWorlds(true);
    setWorldError(null);

    try {
      const response = await apiClient.get<{ success: boolean; worlds: World[] }>('/api/worlds');
      if (response.success) {
        setWorlds(response.worlds);
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Failed to load worlds';
      setWorldError(errorMessage);
      logger.error('Failed to load worlds', { context: 'WorldContext', error: errorMessage });
    } finally {
      setIsLoadingWorlds(false);
    }
  }, [isAuthenticated]);

  /**
   * Load a specific world by ID
   */
  const loadWorld = useCallback(async (worldId: string): Promise<World | null> => {
    if (!isAuthenticated) return null;

    try {
      const response = await apiClient.get<{ success: boolean; world: World }>(`/api/worlds/${worldId}`);
      if (response.success) {
        return response.world;
      }
      return null;
    } catch (error) {
      logger.error('Failed to load world', { context: 'WorldContext', error: error instanceof Error ? error.message : String(error) });
      return null;
    }
  }, [isAuthenticated]);

  /**
   * Create a new world
   */
  const createWorld = useCallback(async (name?: string): Promise<World> => {
    const response = await apiClient.post<{ success: boolean; world: World }>('/api/worlds', { name });
    if (response.success) {
      setWorlds((prev) => [response.world, ...prev]);
      return response.world;
    }
    throw new Error('Failed to create world');
  }, []);

  /**
   * Update an existing world
   */
  const updateWorld = useCallback(async (worldId: string, updates: Partial<World>): Promise<World> => {
    const response = await apiClient.put<{ success: boolean; world: World }>(`/api/worlds/${worldId}`, updates);
    if (response.success) {
      setWorlds((prev) => prev.map((w) => (w.id === worldId ? response.world : w)));
      if (currentWorld?.id === worldId) {
        setCurrentWorld(response.world);
      }
      return response.world;
    }
    throw new Error('Failed to update world');
  }, [currentWorld]);

  /**
   * Delete a world
   */
  const deleteWorld = useCallback(async (worldId: string): Promise<void> => {
    await apiClient.delete(`/api/worlds/${worldId}`);
    setWorlds((prev) => prev.filter((w) => w.id !== worldId));
    if (currentWorld?.id === worldId) {
      setCurrentWorld(null);
      setEntities([]);
    }
  }, [currentWorld]);

  /**
   * Load all entities for a world
   */
  const loadEntities = useCallback(async (worldId: string): Promise<void> => {
    if (!isAuthenticated) return;

    setIsLoadingEntities(true);
    setEntityError(null);

    try {
      const response = await apiClient.get<{ success: boolean; entities: Entity[] }>(
        `/api/worlds/${worldId}/entities`
      );
      if (response.success) {
        setEntities(response.entities);
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Failed to load entities';
      setEntityError(errorMessage);
      logger.error('Failed to load entities', { context: 'WorldContext', error: errorMessage });
    } finally {
      setIsLoadingEntities(false);
    }
  }, [isAuthenticated]);

  /**
   * Load entities by type for a world
   */
  const loadEntitiesByType = useCallback(async (worldId: string, type: EntityType): Promise<Entity[]> => {
    if (!isAuthenticated) return [];

    try {
      const response = await apiClient.get<{ success: boolean; entities: Entity[] }>(
        `/api/worlds/${worldId}/entities?type=${type}`
      );
      if (response.success) {
        return response.entities;
      }
      return [];
    } catch (error) {
      logger.error('Failed to load entities by type', { context: 'WorldContext', error: error instanceof Error ? error.message : String(error) });
      return [];
    }
  }, [isAuthenticated]);

  /**
   * Create a new entity
   */
  const createEntity = useCallback(async (
    worldId: string,
    entityType: EntityType,
    name: string,
    data?: Record<string, unknown>
  ): Promise<Entity> => {
    const response = await apiClient.post<{ success: boolean; entity: Entity }>(
      `/api/worlds/${worldId}/entities`,
      { entityType, name, data }
    );
    if (response.success) {
      setEntities((prev) => [...prev, response.entity]);
      return response.entity;
    }
    throw new Error('Failed to create entity');
  }, []);

  /**
   * Update an existing entity
   */
  const updateEntity = useCallback(async (entityId: string, updates: Partial<Entity>): Promise<Entity> => {
    // Find entity to get worldId
    const entity = entities.find((e) => e.id === entityId);
    if (!entity) {
      throw new Error('Entity not found');
    }

    const response = await apiClient.put<{ success: boolean; entity: Entity }>(
      `/api/worlds/${entity.worldId}/entities/${entityId}`,
      updates
    );
    if (response.success) {
      setEntities((prev) => prev.map((e) => (e.id === entityId ? response.entity : e)));
      return response.entity;
    }
    throw new Error('Failed to update entity');
  }, [entities]);

  /**
   * Delete an entity
   */
  const deleteEntity = useCallback(async (entityId: string): Promise<void> => {
    // Find entity to get worldId
    const entity = entities.find((e) => e.id === entityId);
    if (!entity) {
      throw new Error('Entity not found');
    }

    await apiClient.delete(`/api/worlds/${entity.worldId}/entities/${entityId}`);
    setEntities((prev) => prev.filter((e) => e.id !== entityId));
  }, [entities]);

  /**
   * Get entities by type from current state
   */
  const getEntitiesByType = useCallback((type: EntityType): Entity[] => {
    return entities.filter((e) => e.entityType === type);
  }, [entities]);

  /**
   * Load WorldLore for a world
   */
  const loadWorldLore = useCallback(async (worldId: string): Promise<WorldLore | null> => {
    if (!isAuthenticated) return null;

    setIsLoadingWorldLore(true);

    try {
      const response = await apiClient.get<{ success: boolean; worldLore: WorldLore | null }>(
        `/api/worlds/${worldId}/lore`
      );
      if (response.success && response.worldLore) {
        setWorldLoreState(response.worldLore);
        return response.worldLore;
      }
      setWorldLoreState(null);
      return null;
    } catch (error) {
      logger.error('Failed to load WorldLore', { context: 'WorldContext', error: error instanceof Error ? error.message : String(error) });
      setWorldLoreState(null);
      return null;
    } finally {
      setIsLoadingWorldLore(false);
    }
  }, [isAuthenticated]);

  /**
   * Set WorldLore manually (used when generating new WorldLore)
   */
  const setWorldLore = useCallback((lore: WorldLore | null) => {
    setWorldLoreState(lore);
  }, []);

  // Load worlds on mount if authenticated
  useEffect(() => {
    if (isAuthenticated) {
      loadWorlds();
    }
  }, [isAuthenticated, loadWorlds]);

  // Load entities when current world changes
  useEffect(() => {
    if (currentWorld) {
      loadEntities(currentWorld.id);
    } else {
      setEntities([]);
    }
  }, [currentWorld, loadEntities]);

  // Load WorldLore when current world changes
  useEffect(() => {
    if (currentWorld) {
      loadWorldLore(currentWorld.id);
    } else {
      setWorldLoreState(null);
    }
  }, [currentWorld, loadWorldLore]);

  // Memoized context value to prevent unnecessary re-renders
  const value = useMemo<WorldContextType>(() => ({
    // World state
    worlds,
    currentWorld,
    isLoadingWorlds,
    worldError,

    // Entity state
    entities,
    isLoadingEntities,
    entityError,

    // WorldLore state
    worldLore,
    isLoadingWorldLore,

    // World operations
    loadWorlds,
    loadWorld,
    createWorld,
    updateWorld,
    deleteWorld,
    setCurrentWorld,

    // Entity operations
    loadEntities,
    loadEntitiesByType,
    createEntity,
    updateEntity,
    deleteEntity,
    getEntitiesByType,

    // WorldLore operations
    loadWorldLore,
    setWorldLore,
  }), [
    worlds,
    currentWorld,
    isLoadingWorlds,
    worldError,
    entities,
    isLoadingEntities,
    entityError,
    worldLore,
    isLoadingWorldLore,
    loadWorlds,
    loadWorld,
    createWorld,
    updateWorld,
    deleteWorld,
    loadEntities,
    loadEntitiesByType,
    createEntity,
    updateEntity,
    deleteEntity,
    getEntitiesByType,
    loadWorldLore,
    setWorldLore,
  ]);

  return <WorldContext.Provider value={value}>{children}</WorldContext.Provider>;
};

/**
 * Hook to use world context
 */
export const useWorld = (): WorldContextType => {
  const context = useContext(WorldContext);
  if (context === undefined) {
    throw new Error('useWorld must be used within a WorldProvider');
  }
  return context;
};
