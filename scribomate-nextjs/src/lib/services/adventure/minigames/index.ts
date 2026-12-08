/**
 * Adventure Mini-Games — barrel re-export
 *
 * Re-exports the public surface of the minigames module so consumers can
 * import via '@/lib/services/adventure/minigames' without reaching into
 * sub-files directly.
 *
 * NOTE: Do NOT import individual engine.ts files via this barrel — they
 * stay co-located with their UI components for tree-shaking.
 */

export {
  MINIGAME_REGISTRY,
  getAvailablePool,
  getMiniGameMetadata,
  isMiniGameAvailable,
} from './pool';

export type { MiniGameMetadata, PoolFilterContext } from './pool';
