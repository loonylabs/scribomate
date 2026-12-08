/**
 * useAdventureSession — re-export shim.
 *
 * The implementation moved to `AdventureSessionProvider.tsx` (lifted into
 * a layout-level Context so Shell + Map share a single state instance).
 * This file stays as a stable import path for consumers; the public hook
 * signature is unchanged (still accepts an `adventureId` arg, returns
 * the same `UseAdventureSessionResult`).
 *
 * See AdventureSessionProvider.tsx for the architectural rationale and
 * the travel-animation handoff API.
 */

export {
  useAdventureSession,
  AdventureSessionProvider,
  type UseAdventureSessionResult,
} from './AdventureSessionProvider';
