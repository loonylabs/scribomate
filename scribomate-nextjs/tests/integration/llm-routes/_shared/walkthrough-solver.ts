/**
 * Adventure Walkthrough Solver — deterministic code-driven game player.
 *
 * Given an AdventureSkeleton + active session, walks the adventure to a
 * `won` outcome by:
 *   1. Inspecting `state.currentBeatId` and its completion trigger
 *   2. Picking the right action to satisfy the trigger:
 *        - has-item        → walk to location, TAKE the item
 *        - has-knowledge   → find Interactable emitting the factId, USE/DARE it
 *        - visited-location → /move to the location (BFS path)
 *        - npc-status      → find Interactable emitting the status, USE/DARE it
 *                            (or COMBAT-DARE if status='defeated' on a combat opp)
 *        - combat-won      → DARE the COMBAT beat repeatedly until victory
 *        - all-of / any-of → recurse into first unsatisfied sub-trigger
 *   3. Trusting the engine to advance beats: `finalize()` evaluates the
 *      trigger after every applyEvents and emits BeatCompletedEvent code-side.
 *      Therefore we never have to interpret LLM narration — we read
 *      `state.currentBeatId` from `response.newState`.
 *
 * The solver does NOT interpret LLM narration. The engine is code-driven —
 * the LLM is pure narration after the BeatCompletionTrigger refactor.
 *
 * Used by: tests/integration/llm-routes/routes/adventure-walkthrough.live.test.ts
 */
import { NextRequest } from 'next/server';
import { evaluateTrigger } from '@/lib/services/adventure/triggerEvaluator';
import { isCombatBeat } from '@/lib/services/adventure/beatProgression';
import type {
  AdventureSkeleton,
  AdventureSessionState,
  AdventureLocation,
  Interactable,
  BeatCompletionTrigger,
  AdventureBeat,
  CombatBeat,
  PlayerAction,
  TurnEvent,
} from '@/shared/types/adventure.types';

// ============================================================================
// Public API
// ============================================================================

export interface WalkthroughOptions {
  sessionId: string;
  skeleton: AdventureSkeleton;
  initialState: AdventureSessionState;
  /** Brief progress log (one line per action). */
  log?: (msg: string) => void;
  /** Stop hard at this many total actions (default 100). */
  maxActions?: number;
  /** Stop hard if a single beat hasn't advanced after this many actions (default 25). */
  maxStuckActionsPerBeat?: number;
}

export interface WalkthroughStep {
  beatId: number;
  beatType: string;
  kind: 'move' | 'turn';
  action: PlayerAction | { targetLocationId: string };
  ended: 'won' | 'lost' | null;
  events?: TurnEvent[];
}

export interface WalkthroughReport {
  outcome: 'won' | 'stuck' | 'error';
  steps: WalkthroughStep[];
  totalActions: number;
  finalState: AdventureSessionState;
  stuckReason?: string;
  stuckBeatId?: number;
  error?: string;
}

// ============================================================================
// Solver
// ============================================================================

export async function walkAdventureToWin(
  opts: WalkthroughOptions,
): Promise<WalkthroughReport> {
  const log = opts.log ?? (() => {});
  const maxActions = opts.maxActions ?? 100;
  const maxStuckPerBeat = opts.maxStuckActionsPerBeat ?? 25;
  const steps: WalkthroughStep[] = [];

  let state = opts.initialState;
  let actionsTaken = 0;
  let stuckCounter: { beatId: number; count: number } = {
    beatId: state.currentBeatId,
    count: 0,
  };

  log(
    `[walkthrough] start: beat=${state.currentBeatId} loc=${state.currentLocationId} inv=[${state.inventory.join(',')}]`,
  );

  while (actionsTaken < maxActions) {
    const currentBeat = opts.skeleton.beats.find((b) => b.id === state.currentBeatId);
    if (!currentBeat) {
      return {
        outcome: 'error',
        steps,
        totalActions: actionsTaken,
        finalState: state,
        error: `state.currentBeatId=${state.currentBeatId} not in skeleton`,
      };
    }

    // Track per-beat stuck count
    if (stuckCounter.beatId !== currentBeat.id) {
      stuckCounter = { beatId: currentBeat.id, count: 0 };
    }
    if (stuckCounter.count >= maxStuckPerBeat) {
      return {
        outcome: 'stuck',
        steps,
        totalActions: actionsTaken,
        finalState: state,
        stuckBeatId: currentBeat.id,
        stuckReason:
          `Beat ${currentBeat.id} (${currentBeat.type}) did not advance after ${maxStuckPerBeat} actions. ` +
          `trigger=${JSON.stringify(currentBeat.completion)} ` +
          `loc=${state.currentLocationId} inv=[${state.inventory.join(',')}] ` +
          `knowledge=[${state.knowledgeGained.map((k) => k.id).join(',')}]`,
      };
    }

    // -----------------------------------------------------------------
    // Phase A — make sure beat pre-gate items are in inventory
    // -----------------------------------------------------------------
    const missingGateItem = (currentBeat.requiredItems ?? []).find(
      (id) => !state.inventory.includes(id),
    );
    if (missingGateItem) {
      const result = await acquireItem(missingGateItem, state, opts, log);
      if (!result.ok) {
        return {
          outcome: 'stuck',
          steps,
          totalActions: actionsTaken,
          finalState: state,
          stuckBeatId: currentBeat.id,
          stuckReason: `Cannot acquire pre-gate item "${missingGateItem}": ${result.reason}`,
        };
      }
      state = result.state;
      for (const s of result.steps) steps.push(s);
      actionsTaken += result.steps.length;
      stuckCounter.count += result.steps.length;
      if (result.ended === 'won') {
        return finalReport('won', steps, actionsTaken, state);
      }
      continue;
    }

    // -----------------------------------------------------------------
    // Phase B — is the trigger already satisfied? Then do a trivial LOOK
    //   to let the engine's finalize() emit BeatCompletedEvent.
    // -----------------------------------------------------------------
    if (evaluateTrigger(currentBeat.completion, state, opts.skeleton)) {
      log(
        `[walkthrough] beat=${currentBeat.id} trigger already satisfied — trivial LOOK to finalize`,
      );
      const r = await callTurnRoute(opts.sessionId, { verb: 'LOOK' });
      steps.push({
        beatId: currentBeat.id,
        beatType: currentBeat.type,
        kind: 'turn',
        action: { verb: 'LOOK' },
        ended: r.ended,
        events: r.events,
      });
      state = r.newState;
      actionsTaken += 1;
      stuckCounter.count += 1;
      if (r.ended === 'won') return finalReport('won', steps, actionsTaken, state);
      continue;
    }

    // -----------------------------------------------------------------
    // Phase C — pick an action that progresses the trigger
    // -----------------------------------------------------------------
    const plan = pickActionForTrigger(currentBeat.completion, state, opts.skeleton, currentBeat);
    if (!plan) {
      return {
        outcome: 'stuck',
        steps,
        totalActions: actionsTaken,
        finalState: state,
        stuckBeatId: currentBeat.id,
        stuckReason:
          `No action picker found for trigger=${JSON.stringify(currentBeat.completion)} ` +
          `at loc=${state.currentLocationId}`,
      };
    }

    const exec = await executePlan(plan, state, opts, log);
    if (!exec.ok) {
      return {
        outcome: 'stuck',
        steps,
        totalActions: actionsTaken,
        finalState: state,
        stuckBeatId: currentBeat.id,
        stuckReason: `Plan execution failed: ${exec.reason}`,
      };
    }
    state = exec.state;
    for (const s of exec.steps) steps.push(s);
    actionsTaken += exec.steps.length;
    stuckCounter.count += exec.steps.length;
    if (exec.ended === 'won') return finalReport('won', steps, actionsTaken, state);
  }

  return {
    outcome: 'stuck',
    steps,
    totalActions: actionsTaken,
    finalState: state,
    stuckReason: `Exhausted maxActions=${maxActions} without winning`,
    stuckBeatId: state.currentBeatId,
  };
}

function finalReport(
  outcome: 'won',
  steps: WalkthroughStep[],
  totalActions: number,
  finalState: AdventureSessionState,
): WalkthroughReport {
  return { outcome, steps, totalActions, finalState };
}

// ============================================================================
// Action picker
// ============================================================================

interface PlanWalkAndTake {
  kind: 'walk-and-take';
  itemId: string;
  destLocationId: string;
}
interface PlanWalkAndUse {
  kind: 'walk-and-use';
  destLocationId: string;
  interactableId: string;
  secondaryTargetId: string;
}
interface PlanWalkAndDare {
  kind: 'walk-and-dare';
  destLocationId: string;
  interactableId: string;
}
interface PlanMove {
  kind: 'move';
  destLocationId: string;
}
interface PlanCombatDare {
  kind: 'combat-dare';
  combatBeatId: number;
}
interface PlanSelfDare {
  /**
   * DARE on `__player_self__`. Used when a knowledge fact is emitted by
   * a `playerSelf.dares[]` entry rather than a regular Interactable —
   * the LLM is allowed to put the player's introspective realization
   * onto playerSelf, and the engine handles it via processSelfAction.
   */
  kind: 'self-dare';
}
interface PlanSelfUse {
  /**
   * USE knowledge:<factId> on `__player_self__`. Currently unused (LLM
   * tends to put facts on dares, not useCombinations), but reserved.
   */
  kind: 'self-use';
  secondaryTargetId: string;
}

type ActionPlan =
  | PlanWalkAndTake
  | PlanWalkAndUse
  | PlanWalkAndDare
  | PlanMove
  | PlanCombatDare
  | PlanSelfDare
  | PlanSelfUse;

function pickActionForTrigger(
  trigger: BeatCompletionTrigger,
  state: AdventureSessionState,
  skeleton: AdventureSkeleton,
  currentBeat: AdventureBeat,
): ActionPlan | null {
  switch (trigger.kind) {
    case 'has-item': {
      const missing = trigger.itemIds.find((id) => !state.inventory.includes(id));
      if (!missing) return null;
      return planAcquireItem(missing, state, skeleton);
    }

    case 'has-knowledge': {
      const known = new Set(state.knowledgeGained.map((k) => k.id));
      const missing = trigger.factIds.find((id) => !known.has(id));
      if (!missing) return null;
      return planEmitKnowledge(missing, state, skeleton);
    }

    case 'visited-location': {
      const visited = new Set(state.visitedLocations);
      const missing = trigger.locationIds.find((id) => !visited.has(id));
      if (!missing) return null;
      return { kind: 'move', destLocationId: missing };
    }

    case 'npc-status': {
      // If status='defeated' and there is a COMBAT-beat with this opponent,
      // and we are already AT that combat beat, drive combat.
      if (trigger.status === 'defeated') {
        if (isCombatBeat(currentBeat) && currentBeat.opponentNpcId === trigger.npcId) {
          return { kind: 'combat-dare', combatBeatId: currentBeat.id };
        }
      }
      // Otherwise find an Interactable whose action emits the matching status.
      return planEmitNpcStatus(trigger.npcId, trigger.status, state, skeleton);
    }

    case 'combat-won': {
      // Find the COMBAT-beat with this opponent.
      const combat = skeleton.beats.find(
        (b): b is CombatBeat =>
          isCombatBeat(b) && b.opponentNpcId === trigger.opponentNpcId,
      );
      if (!combat) return null;
      // Must be current beat for engine to apply combat-progress.
      if (combat.id !== state.currentBeatId) return null;
      return { kind: 'combat-dare', combatBeatId: combat.id };
    }

    case 'all-of': {
      // First unsatisfied sub-trigger.
      for (const sub of trigger.triggers) {
        if (!evaluateTrigger(sub, state, skeleton)) {
          const plan = pickActionForTrigger(sub, state, skeleton, currentBeat);
          if (plan) return plan;
        }
      }
      return null;
    }

    case 'any-of': {
      // Pick the first sub-trigger we can plan for.
      for (const sub of trigger.triggers) {
        if (evaluateTrigger(sub, state, skeleton)) return null; // already satisfied
        const plan = pickActionForTrigger(sub, state, skeleton, currentBeat);
        if (plan) return plan;
      }
      return null;
    }
  }
}

function planAcquireItem(
  itemId: string,
  state: AdventureSessionState,
  skeleton: AdventureSkeleton,
): ActionPlan | null {
  const item = skeleton.items.find((i) => i.id === itemId);
  if (!item) return null;

  // Direct pickup: item lives at a regular location id
  if (!item.initialLocation.startsWith('npc:')) {
    return { kind: 'walk-and-take', itemId, destLocationId: item.initialLocation };
  }

  // Item held by an NPC — try to find an Interactable that emits the
  // matching inventoryAdd event. (Rare; LITE-fixtures usually skip this.)
  for (const loc of skeleton.locations) {
    for (const ix of loc.interactables) {
      const hit = findInteractableEventCombo(ix, (e) =>
        isInventoryAddEvent(e, itemId),
      );
      if (hit) {
        if (hit.kind === 'use') {
          return {
            kind: 'walk-and-use',
            destLocationId: loc.id,
            interactableId: ix.id,
            secondaryTargetId: hit.useKey,
          };
        }
        return {
          kind: 'walk-and-dare',
          destLocationId: loc.id,
          interactableId: ix.id,
        };
      }
    }
  }
  return null;
}

function planEmitKnowledge(
  factId: string,
  _state: AdventureSessionState,
  skeleton: AdventureSkeleton,
): ActionPlan | null {
  // 1. Regular interactables — most common emission path.
  for (const loc of skeleton.locations) {
    for (const ix of loc.interactables) {
      const hit = findInteractableEventCombo(ix, (e) =>
        isKnowledgeGainedEvent(e, factId),
      );
      if (hit) {
        if (hit.kind === 'use') {
          return {
            kind: 'walk-and-use',
            destLocationId: loc.id,
            interactableId: ix.id,
            secondaryTargetId: hit.useKey,
          };
        }
        return {
          kind: 'walk-and-dare',
          destLocationId: loc.id,
          interactableId: ix.id,
        };
      }
    }
  }

  // 2. playerSelf.dares — introspective knowledge gains (e.g. self-realization
  //    of courage). The engine routes DARE __player_self__ through
  //    processSelfAction which rolls dice + applies the matching dare's
  //    onSuccess/Partial/Fail events.
  for (const dare of skeleton.playerSelf.dares ?? []) {
    const success = dare.onSuccess?.events ?? [];
    const partial = dare.onPartial?.events ?? [];
    if (
      success.some((e) => isKnowledgeGainedEvent(e, factId)) ||
      partial.some((e) => isKnowledgeGainedEvent(e, factId))
    ) {
      return { kind: 'self-dare' };
    }
  }

  // 3. playerSelf.useCombinations — "use a memory/item on yourself" outcomes.
  for (const [useKey, outcome] of Object.entries(
    skeleton.playerSelf.useCombinations ?? {},
  )) {
    if (outcome.events.some((e) => isKnowledgeGainedEvent(e, factId))) {
      return { kind: 'self-use', secondaryTargetId: useKey };
    }
  }

  return null;
}

function planEmitNpcStatus(
  npcId: string,
  status: string,
  _state: AdventureSessionState,
  skeleton: AdventureSkeleton,
): ActionPlan | null {
  for (const loc of skeleton.locations) {
    for (const ix of loc.interactables) {
      const hit = findInteractableEventCombo(ix, (e) =>
        isNpcStatusEvent(e, npcId, status),
      );
      if (hit) {
        if (hit.kind === 'use') {
          return {
            kind: 'walk-and-use',
            destLocationId: loc.id,
            interactableId: ix.id,
            secondaryTargetId: hit.useKey,
          };
        }
        return {
          kind: 'walk-and-dare',
          destLocationId: loc.id,
          interactableId: ix.id,
        };
      }
    }
  }
  return null;
}

// ============================================================================
// Action execution (drives the HTTP routes)
// ============================================================================

interface ExecResultOk {
  ok: true;
  state: AdventureSessionState;
  steps: WalkthroughStep[];
  ended: 'won' | 'lost' | null;
}
interface ExecResultErr {
  ok: false;
  reason: string;
}
type ExecResult = ExecResultOk | ExecResultErr;

async function executePlan(
  plan: ActionPlan,
  state: AdventureSessionState,
  opts: WalkthroughOptions,
  log: (msg: string) => void,
): Promise<ExecResult> {
  switch (plan.kind) {
    case 'move':
      return moveTo(plan.destLocationId, state, opts, log);

    case 'walk-and-take': {
      const moved = await moveTo(plan.destLocationId, state, opts, log);
      if (!moved.ok) return moved;
      state = moved.state;
      const all: WalkthroughStep[] = [...moved.steps];
      if (moved.ended === 'won') return { ok: true, state, steps: all, ended: 'won' };

      // TAKE is code-authoritative since the turnEngine TAKE-fast-path:
      // the engine emits `inventoryAdd` itself if `resolveTarget` validated
      // the item is here + not already in inventory + pickupable. So one
      // call is enough. If inventory STILL doesn't contain the item after
      // a successful turn, something is structurally wrong (e.g. wrong
      // initialLocation, not pickupable) — fail fast with diagnostics.
      const r = await callTurnRoute(opts.sessionId, {
        verb: 'TAKE',
        targetId: plan.itemId,
      });
      all.push({
        beatId: state.currentBeatId,
        beatType: '?',
        kind: 'turn',
        action: { verb: 'TAKE', targetId: plan.itemId },
        ended: r.ended,
        events: r.events,
      });
      state = r.newState;
      if (r.ended === 'won') return { ok: true, state, steps: all, ended: 'won' };
      if (state.inventory.includes(plan.itemId)) {
        log(
          `[walkthrough] TAKE ${plan.itemId} @ ${state.currentLocationId} → inv=[${state.inventory.join(',')}]`,
        );
        return { ok: true, state, steps: all, ended: r.ended };
      }
      const itemMeta = opts.skeleton.items.find((i) => i.id === plan.itemId);
      return {
        ok: false,
        reason:
          `TAKE ${plan.itemId} at ${state.currentLocationId} did not add item to inventory. ` +
          `item.initialLocation=${itemMeta?.initialLocation ?? '?'} pickupable=${itemMeta?.pickupable ?? '?'} purpose=${itemMeta?.purpose ?? '?'} requiredForBeat=${itemMeta?.requiredForBeat ?? '-'}`,
      };
    }

    case 'walk-and-use': {
      const moved = await moveTo(plan.destLocationId, state, opts, log);
      if (!moved.ok) return moved;
      state = moved.state;
      const all: WalkthroughStep[] = [...moved.steps];
      if (moved.ended === 'won') return { ok: true, state, steps: all, ended: 'won' };
      const r = await callTurnRoute(opts.sessionId, {
        verb: 'USE',
        targetId: plan.interactableId,
        secondaryTargetId: plan.secondaryTargetId,
      });
      log(
        `[walkthrough] USE ${plan.interactableId} WITH ${plan.secondaryTargetId} @ ${state.currentLocationId} → beat=${r.newState.currentBeatId}`,
      );
      all.push({
        beatId: state.currentBeatId,
        beatType: '?',
        kind: 'turn',
        action: {
          verb: 'USE',
          targetId: plan.interactableId,
          secondaryTargetId: plan.secondaryTargetId,
        },
        ended: r.ended,
        events: r.events,
      });
      return { ok: true, state: r.newState, steps: all, ended: r.ended };
    }

    case 'walk-and-dare': {
      const moved = await moveTo(plan.destLocationId, state, opts, log);
      if (!moved.ok) return moved;
      state = moved.state;
      const all: WalkthroughStep[] = [...moved.steps];
      if (moved.ended === 'won') return { ok: true, state, steps: all, ended: 'won' };
      // DARE the Interactable. The dice may fail — retry up to 5 times.
      for (let attempt = 0; attempt < 8; attempt++) {
        const r = await callTurnRoute(opts.sessionId, {
          verb: 'DARE',
          targetId: plan.interactableId,
        });
        log(
          `[walkthrough] DARE ${plan.interactableId} attempt=${attempt + 1} → beat=${r.newState.currentBeatId} ended=${r.ended ?? '-'}`,
        );
        all.push({
          beatId: state.currentBeatId,
          beatType: '?',
          kind: 'turn',
          action: { verb: 'DARE', targetId: plan.interactableId },
          ended: r.ended,
          events: r.events,
        });
        state = r.newState;
        if (r.ended === 'won') return { ok: true, state, steps: all, ended: 'won' };
        // Did the beat advance? Then success.
        if (r.newState.currentBeatId !== state.currentBeatId) {
          return { ok: true, state, steps: all, ended: r.ended };
        }
        // Otherwise loop and roll again.
      }
      return { ok: true, state, steps: all, ended: null };
    }

    case 'combat-dare': {
      const all: WalkthroughStep[] = [];
      // Up to maxAttempts on the COMBAT beat. Engine handles dice + counter.
      const combat = (await Promise.resolve(state)).beatProgress;
      void combat;
      for (let attempt = 0; attempt < 30; attempt++) {
        const r = await callTurnRoute(opts.sessionId, { verb: 'DARE' });
        log(
          `[walkthrough] COMBAT-DARE attempt=${attempt + 1} → beat=${r.newState.currentBeatId} progress=${JSON.stringify(r.newState.beatProgress[plan.combatBeatId])} ended=${r.ended ?? '-'}`,
        );
        all.push({
          beatId: state.currentBeatId,
          beatType: 'COMBAT',
          kind: 'turn',
          action: { verb: 'DARE' },
          ended: r.ended,
          events: r.events,
        });
        state = r.newState;
        if (r.ended === 'won') return { ok: true, state, steps: all, ended: 'won' };
        if (state.currentBeatId !== plan.combatBeatId) {
          // Beat advanced — combat won (or otherwise resolved).
          return { ok: true, state, steps: all, ended: r.ended };
        }
        if (r.ended === 'lost') {
          return { ok: false, reason: `Combat beat ${plan.combatBeatId} lost` };
        }
      }
      return { ok: true, state, steps: all, ended: null };
    }

    case 'self-dare': {
      // DARE __player_self__ — engine routes through processSelfAction →
      // picks first matching dare → rolls dice → applies onSuccess events.
      // Dice may fail; retry like walk-and-dare.
      const all: WalkthroughStep[] = [];
      const startBeat = state.currentBeatId;
      for (let attempt = 0; attempt < 8; attempt++) {
        const r = await callTurnRoute(opts.sessionId, {
          verb: 'DARE',
          targetId: '__player_self__',
        });
        log(
          `[walkthrough] SELF-DARE attempt=${attempt + 1} → beat=${r.newState.currentBeatId} knowledge=[${r.newState.knowledgeGained.map((k) => k.id).join(',')}] ended=${r.ended ?? '-'}`,
        );
        all.push({
          beatId: state.currentBeatId,
          beatType: '?',
          kind: 'turn',
          action: { verb: 'DARE', targetId: '__player_self__' },
          ended: r.ended,
          events: r.events,
        });
        state = r.newState;
        if (r.ended === 'won') return { ok: true, state, steps: all, ended: 'won' };
        if (state.currentBeatId !== startBeat) {
          // Knowledge satisfied → beat advanced.
          return { ok: true, state, steps: all, ended: r.ended };
        }
      }
      return { ok: true, state, steps: all, ended: null };
    }

    case 'self-use': {
      const r = await callTurnRoute(opts.sessionId, {
        verb: 'USE',
        targetId: '__player_self__',
        secondaryTargetId: plan.secondaryTargetId,
      });
      log(
        `[walkthrough] SELF-USE ${plan.secondaryTargetId} → beat=${r.newState.currentBeatId} ended=${r.ended ?? '-'}`,
      );
      return {
        ok: true,
        state: r.newState,
        steps: [
          {
            beatId: state.currentBeatId,
            beatType: '?',
            kind: 'turn',
            action: {
              verb: 'USE',
              targetId: '__player_self__',
              secondaryTargetId: plan.secondaryTargetId,
            },
            ended: r.ended,
            events: r.events,
          },
        ],
        ended: r.ended,
      };
    }
  }
}

// ============================================================================
// Movement (BFS over outgoing edges, beat-gate-aware)
// ============================================================================

async function moveTo(
  destLocationId: string,
  state: AdventureSessionState,
  opts: WalkthroughOptions,
  log: (msg: string) => void,
): Promise<ExecResult> {
  if (state.currentLocationId === destLocationId) {
    return { ok: true, state, steps: [], ended: null };
  }

  // Visited-jump fast path
  if (state.visitedLocations.includes(destLocationId)) {
    const r = await callMoveRoute(opts.sessionId, destLocationId);
    log(`[walkthrough] MOVE visited-jump ${state.currentLocationId} → ${destLocationId}`);
    return {
      ok: true,
      state: r.newState,
      steps: [
        {
          beatId: state.currentBeatId,
          beatType: '?',
          kind: 'move',
          action: { targetLocationId: destLocationId },
          ended: null,
        },
      ],
      ended: null,
    };
  }

  const path = shortestPath(
    opts.skeleton,
    state.currentLocationId,
    destLocationId,
    state.currentBeatId,
  );
  if (!path) {
    return {
      ok: false,
      reason: `No path from ${state.currentLocationId} to ${destLocationId} at beat ${state.currentBeatId}`,
    };
  }

  const steps: WalkthroughStep[] = [];
  let cur = state;
  for (const next of path) {
    const r = await callMoveRoute(opts.sessionId, next);
    log(`[walkthrough] MOVE ${cur.currentLocationId} → ${next}`);
    steps.push({
      beatId: cur.currentBeatId,
      beatType: '?',
      kind: 'move',
      action: { targetLocationId: next },
      ended: null,
    });
    cur = r.newState;
  }

  return { ok: true, state: cur, steps, ended: null };
}

/** BFS via outgoing connectionIds, respecting beat-gates. */
function shortestPath(
  skeleton: AdventureSkeleton,
  from: string,
  to: string,
  currentBeatId: number,
): string[] | null {
  if (from === to) return [];
  const locById = new Map(skeleton.locations.map((l) => [l.id, l]));
  const seen = new Set<string>([from]);
  type QueueEntry = { node: string; path: string[] };
  const queue: QueueEntry[] = [{ node: from, path: [] }];

  while (queue.length > 0) {
    const { node, path } = queue.shift()!;
    const loc = locById.get(node);
    if (!loc) continue;

    for (const next of loc.connectionIds) {
      if (seen.has(next)) continue;
      const nextLoc = locById.get(next);
      if (!nextLoc) continue;
      if (
        nextLoc.requiredBeatId !== undefined &&
        nextLoc.requiredBeatId > currentBeatId
      ) {
        continue;
      }
      const newPath = [...path, next];
      if (next === to) return newPath;
      seen.add(next);
      queue.push({ node: next, path: newPath });
    }
  }
  return null;
}

// ============================================================================
// Helpers — find Interactable events
// ============================================================================

type InteractableHit =
  | { kind: 'use'; useKey: string }
  | { kind: 'dare-success' };

function findInteractableEventCombo(
  ix: Interactable,
  predicate: (event: unknown) => boolean,
): InteractableHit | null {
  if (ix.useCombinations) {
    for (const [key, outcome] of Object.entries(ix.useCombinations)) {
      if (outcome.events.some((e) => predicate(e))) {
        return { kind: 'use', useKey: key };
      }
    }
  }
  if (ix.dare) {
    if (ix.dare.onSuccess.events.some((e) => predicate(e))) {
      return { kind: 'dare-success' };
    }
    // We don't try onPartial/onFail — solver aims for success branch.
  }
  return null;
}

function isInventoryAddEvent(e: unknown, itemId: string): boolean {
  const ev = e as { type?: string; itemId?: string };
  return ev?.type === 'inventoryAdd' && ev.itemId === itemId;
}
function isKnowledgeGainedEvent(e: unknown, factId: string): boolean {
  const ev = e as { type?: string; factId?: string };
  return ev?.type === 'knowledgeGained' && ev.factId === factId;
}
function isNpcStatusEvent(e: unknown, npcId: string, status: string): boolean {
  const ev = e as { type?: string; npcId?: string; status?: string };
  return ev?.type === 'npcStatusChange' && ev.npcId === npcId && ev.status === status;
}

// ============================================================================
// Pre-gate item acquisition (called from main loop)
// ============================================================================

async function acquireItem(
  itemId: string,
  state: AdventureSessionState,
  opts: WalkthroughOptions,
  log: (msg: string) => void,
): Promise<ExecResult> {
  const plan = planAcquireItem(itemId, state, opts.skeleton);
  if (!plan) {
    return { ok: false, reason: `No plan to acquire item ${itemId}` };
  }
  return executePlan(plan, state, opts, log);
}

// ============================================================================
// HTTP route callers — invoke the real Next.js route handlers
// ============================================================================

interface TurnRouteResponse {
  newState: AdventureSessionState;
  events: TurnEvent[];
  ended: 'won' | 'lost' | null;
}

async function callTurnRoute(
  sessionId: string,
  action: PlayerAction,
): Promise<TurnRouteResponse> {
  const mod = await import('@/app/api/adventure/sessions/[sessionId]/turn/route');
  const req = new NextRequest(
    `http://localhost/api/adventure/sessions/${sessionId}/turn`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(action),
    },
  );
  const res = await mod.POST(req, { params: Promise.resolve({ sessionId }) });
  if (res.status !== 200) {
    const errBody = await res.text();
    throw new Error(`POST /turn returned ${res.status}: ${errBody}`);
  }
  const body = (await res.json()) as {
    success: boolean;
    events: TurnEvent[];
    newState: AdventureSessionState;
    ended: 'won' | 'lost' | null;
  };
  if (!body.success) {
    throw new Error(`/turn response success=false: ${JSON.stringify(body)}`);
  }
  return { newState: body.newState, events: body.events, ended: body.ended };
}

interface MoveRouteResponse {
  newState: AdventureSessionState;
  narration?: string;
}

async function callMoveRoute(
  sessionId: string,
  targetLocationId: string,
): Promise<MoveRouteResponse> {
  const mod = await import('@/app/api/adventure/sessions/[sessionId]/move/route');
  const req = new NextRequest(
    `http://localhost/api/adventure/sessions/${sessionId}/move`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ targetLocationId }),
    },
  );
  const res = await mod.POST(req, { params: Promise.resolve({ sessionId }) });
  if (res.status !== 200) {
    const errBody = await res.text();
    throw new Error(`POST /move returned ${res.status}: ${errBody}`);
  }
  const body = (await res.json()) as {
    success: boolean;
    newState: AdventureSessionState;
    narration?: string;
  };
  if (!body.success) {
    throw new Error(`/move response success=false: ${JSON.stringify(body)}`);
  }
  return { newState: body.newState, narration: body.narration };
}

/** Helper used by the test for typed location lookups. */
export function findLocation(
  skeleton: AdventureSkeleton,
  id: string,
): AdventureLocation | undefined {
  return skeleton.locations.find((l) => l.id === id);
}
