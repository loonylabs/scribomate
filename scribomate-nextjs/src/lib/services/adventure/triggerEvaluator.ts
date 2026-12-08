/**
 * Trigger Evaluator — code-side authoritative beat-completion check.
 *
 * Pure function: takes a `BeatCompletionTrigger`, the live session state,
 * and the skeleton; returns whether the trigger is currently satisfied.
 *
 * Called by `turnEngine.processTurn` after every successful `applyEvents`.
 * If the current beat's trigger fires, the engine emits `BeatCompletedEvent`
 * regardless of what the LLM said — strict mode, code is authoritative.
 */
import type {
  AdventureSessionState,
  AdventureSkeleton,
  BeatCompletionTrigger,
  CombatBeat,
} from '@/shared/types/adventure.types';
import { isCombatBeat } from './beatProgression';

/**
 * Evaluate a trigger against the current session state.
 *
 * Semantics:
 *   - has-item: every itemId in state.inventory
 *   - has-knowledge: every factId in state.knowledgeGained
 *   - visited-location: every locationId in state.visitedLocations
 *   - npc-status: state.npcStatuses[npcId] === status
 *   - combat-won: there is a CombatBeat C with opponentNpcId === target AND
 *     state.beatProgress[C.id].successes >= C.requiredSuccesses
 *   - all-of: every sub-trigger holds (empty list = true)
 *   - any-of: at least one sub-trigger holds (empty list = false)
 */
export function evaluateTrigger(
  trigger: BeatCompletionTrigger,
  state: AdventureSessionState,
  skeleton: AdventureSkeleton,
): boolean {
  switch (trigger.kind) {
    case 'has-item': {
      const inv = new Set(state.inventory);
      return trigger.itemIds.every((id) => inv.has(id));
    }
    case 'has-knowledge': {
      const known = new Set(state.knowledgeGained.map((k) => k.id));
      return trigger.factIds.every((id) => known.has(id));
    }
    case 'visited-location': {
      const visited = new Set(state.visitedLocations);
      return trigger.locationIds.every((id) => visited.has(id));
    }
    case 'npc-status':
      return state.npcStatuses[trigger.npcId] === trigger.status;
    case 'combat-won': {
      const combat = skeleton.beats.find(
        (b): b is CombatBeat =>
          isCombatBeat(b) && b.opponentNpcId === trigger.opponentNpcId,
      );
      if (!combat) return false;
      const progress = state.beatProgress[combat.id];
      if (!progress) return false;
      return progress.successes >= combat.requiredSuccesses;
    }
    case 'all-of':
      // Vacuous true on empty — consistent with conjunction-over-empty-set.
      return trigger.triggers.every((t) => evaluateTrigger(t, state, skeleton));
    case 'any-of':
      // Vacuous false on empty — consistent with disjunction-over-empty-set.
      return trigger.triggers.some((t) => evaluateTrigger(t, state, skeleton));
  }
}
