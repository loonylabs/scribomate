/**
 * Turn Engine — server-side core of the Adventure play loop.
 *
 * Contract (pure-ish):
 *   processTurn(session, skeleton, action, deps) → { events, newState, llmCall? }
 *
 * Internally:
 *   1. Verb + target validation
 *   2. LOOK-cache hit-path (no LLM)
 *   3. Canned Interactable action hit-path (no LLM)
 *   4. Beat-gate pre-check (requiredItems / requiredKnowledge — returns
 *      GateBlockedEvent, no LLM, no charge)
 *   5. Dice-driven path (DARE on Interactable.dare or COMBAT beat) —
 *      code rolls, branches outcome by level
 *   6. LLM path — injected `llmCaller` produces narration + events
 *
 * Beat-completion + adventure-end detection is delegated back to the
 * caller for now: the engine signals via `BeatCompletedEvent` /
 * `AdventureEndedEvent` in `events`, the caller persists.
 *
 * Tests inject a stub `llmCaller` and `rng` for full determinism.
 */

import type {
  AdventureSessionState,
  AdventureSkeleton,
  AdventureItem,
  AdventureLocation,
  AdventureNPC,
  AdventurePlayerSelf,
  Interactable,
  TurnEvent,
  PlayerAction,
  Verb,
  AdventureBeat,
  CombatBeat,
  ActionOutcome,
  KnowledgeFact,
  MiniGameConfig,
} from '@/shared/types/adventure.types';
import { PLAYER_SELF_TARGET_ID } from '@/shared/types/adventure.types';
import {
  roll as rollDice,
  defaultRng,
  type Rng,
  type DiceRoll,
  type RollLevel,
} from './diceRoller';
import {
  checkGate,
  applyCombatRoll,
  isCombatBeat,
  applyBeatCompletion,
  maybeAdvanceBeat,
  nextBeatAfter,
} from './beatProgression';
import { applyEvents, appendTurnEntry, narrationFromEvents } from './eventApplier';
import {
  buildReverseIndex,
  computeNextHint,
  planMovedForward,
} from './walkthroughEngine';
import {
  sanitizeMentionMarkers,
  stripMentionMarkers,
  buildMinigameMarkerId,
} from './inlineMentions';
import { logger } from '@/lib/logging';

/**
 * Locale-specific CTA strings + fallback hook used when the engine emits
 * a pre-game / retry minigame marker into the narration. Hard-coded here
 * intentionally — pulling i18n into the server-side turn engine would add
 * an async dependency for two 3-word strings. Client never overrides the
 * displayText (it renders what the server wrote). If we ever want richer
 * locale support, extract this into a small server-i18n helper.
 */
const MINIGAME_CTA = {
  de: { start: '🎲 Spiel starten', retry: '🔄 Nochmal versuchen' },
  en: { start: '🎲 Start playing', retry: '🔄 Try again' },
} as const;

const FALLBACK_MINIGAME_HOOK = {
  de: 'Eine Herausforderung tut sich auf …',
  en: 'A challenge presents itself …',
} as const;

const LOG_CTX = 'turnEngine';

// ============================================================================
// Public API
// ============================================================================

export interface TurnEngineDeps {
  /** Random number generator (defaults to Math.random). */
  rng?: Rng;
  /**
   * Async LLM-call producing narration + events. Receives a compact
   * context bundle so callers can swap providers. The production
   * integration lives in the /turn route; tests can stub.
   */
  llmCaller?: LLMTurnCaller;
}

export interface LLMTurnContext {
  skeleton: AdventureSkeleton;
  state: AdventureSessionState;
  action: PlayerAction;
  /** Pre-computed rolls (if any) the LLM should narrate around. */
  rolls: DiceRoll[];
  /** Resolved target (already validated). */
  target?: ResolvedTarget;
  /** Current beat for prompt context. */
  currentBeat: AdventureBeat | null;
  /** Stuck-hint level for pacing (0=none, 1=subtle, 2=NPC-inject, 3=hard). */
  stuckHint: 0 | 1 | 2 | 3;
}

export interface LLMTurnResult {
  /**
   * Narration text. The LLM contributes ONLY narration — no state
   * events, no location-hints, no metadata. State mutations
   * (npcStatusChange, knowledgeGained, inventoryAdd, locationChange,
   * combatProgress, beatCompleted, adventureEnded) are the exclusive
   * responsibility of code-driven branches in `processTurn` and canned
   * outcomes in the skeleton (interactable look text,
   * dare.onSuccess/Partial/Fail, useCombinations[].events,
   * playerSelf.dares/useCombinations). "Neuer Weg:"-pills for newly
   * unlocked locations are computed deterministically in `finalize()`
   * from the beat-gate diff, not emitted by the LLM.
   */
  narration: string;
}

export type LLMTurnCaller = (ctx: LLMTurnContext) => Promise<LLMTurnResult>;

export type ResolvedTarget =
  | { kind: 'item'; item: AdventureItem }
  | { kind: 'npc'; npc: AdventureNPC }
  | { kind: 'interactable'; interactable: Interactable; location: AdventureLocation }
  | { kind: 'location'; location: AdventureLocation }
  | { kind: 'self'; playerSelf: AdventurePlayerSelf };

export interface TurnResult {
  events: TurnEvent[];
  newState: AdventureSessionState;
  /**
   * True when the engine concluded the adventure (won/lost). Caller
   * should flip `status` on user_adventure_sessions accordingly.
   */
  ended: 'won' | 'lost' | null;
}

// ============================================================================
// processTurn
// ============================================================================

export async function processTurn(
  session: AdventureSessionState,
  skeleton: AdventureSkeleton,
  action: PlayerAction,
  deps: TurnEngineDeps = {},
): Promise<TurnResult> {
  const rng = deps.rng ?? defaultRng;
  const llmCaller = deps.llmCaller;

  const turnNumber =
    (session.turnLog[session.turnLog.length - 1]?.turnNumber ?? 0) + 1;

  // Snapshot the beat-id BEFORE any state mutation (e.g. Combat-path
  // calls applyBeatCompletion on workState before reaching finalize, so
  // by the time finalize runs, state.currentBeatId would already be
  // advanced). Used in finalize() to compute the diff of newly-unlocked
  // locations against the post-turn beat.
  const initialBeatId = session.currentBeatId;

  // -----------------------------------------------------------------------
  // 1. Resolve target — does it exist in the skeleton + reachable?
  // -----------------------------------------------------------------------
  const targetResolution = resolveTarget(session, skeleton, action);
  if (!targetResolution.ok) {
    return makeImmediateResult(session, skeleton, action, turnNumber, initialBeatId, [
      buildResolutionGateEvent(targetResolution, action),
    ]);
  }
  const target = targetResolution.target;

  // -----------------------------------------------------------------------
  // 2. LOOK-cache fast path
  // -----------------------------------------------------------------------
  if (action.verb === 'LOOK' && target && action.targetId) {
    const cached = session.lookCache[action.targetId];
    if (cached) {
      const narration = cached.de ?? cached.en ?? '';
      return makeImmediateResult(session, skeleton, action, turnNumber, initialBeatId, [
        { type: 'narration', text: narration },
      ]);
    }

    // Canned look text on interactable?
    if (target.kind === 'interactable' && 'text' in target.interactable.look) {
      const text = target.interactable.look.text;
      const narration = text.de ?? text.en ?? '';
      const events: TurnEvent[] = [{ type: 'narration', text: narration }];
      // Save to cache for future LOOK calls
      const newState = {
        ...session,
        lookCache: { ...session.lookCache, [action.targetId]: text },
      };
      return finalize(newState, skeleton, action, events, turnNumber, initialBeatId);
    }
  }

  // -----------------------------------------------------------------------
  // 2b. Self-Action fast path
  //
  // Player clicked own avatar → LOOK / TALK / DARE / USE are introspective
  // actions with canned content from skeleton.playerSelf. TAKE / GIVE are
  // nonsensical on self → fixed gate-blocked message.
  //
  // All branches are code-only, no LLM cost. Returns immediately.
  // -----------------------------------------------------------------------
  if (target?.kind === 'self') {
    return processSelfAction(session, skeleton, action, target.playerSelf, turnNumber, initialBeatId, rng);
  }

  // -----------------------------------------------------------------------
  // 3. Canned USE-combination fast path
  // -----------------------------------------------------------------------
  if (
    action.verb === 'USE' &&
    target?.kind === 'interactable' &&
    target.interactable.useCombinations &&
    action.secondaryTargetId
  ) {
    const outcome = target.interactable.useCombinations[action.secondaryTargetId];
    if (outcome) {
      const events: TurnEvent[] = [];
      if (outcome.narration) {
        events.push({
          type: 'narration',
          text: outcome.narration.de ?? outcome.narration.en ?? '',
        });
      }
      events.push(...(outcome.events as TurnEvent[]));
      return finalize(session, skeleton, action, events, turnNumber, initialBeatId);
    }
  }

  // -----------------------------------------------------------------------
  // 4. Beat-gate pre-check (only for current-beat DARE on COMBAT/CLIMAX)
  // -----------------------------------------------------------------------
  const currentBeat = skeleton.beats.find((b) => b.id === session.currentBeatId) ?? null;
  if (
    action.verb === 'DARE' &&
    currentBeat &&
    (currentBeat.type === 'COMBAT' || currentBeat.type === 'CLIMAX')
  ) {
    const gate = checkGate(session, currentBeat);
    if (gate.gated) {
      const message = gate.message ?? {
        de: 'Du brauchst etwas, was du noch nicht hast.',
        en: 'You need something you do not yet have.',
      };
      return makeImmediateResult(session, skeleton, action, turnNumber, initialBeatId, [
        {
          type: 'gateBlocked',
          reason: gate.reason,
          message,
        },
      ]);
    }
  }

  // -----------------------------------------------------------------------
  // 5. DARE on Interactable.dare (canned branched outcomes)
  //
  // Discriminated by dare.kind:
  //   - 'minigame' — frontend already played the mini-game and supplied
  //     `action.minigameResult`. We map success/partial/fail directly to
  //     the same branches as a dice roll (no rollRequired/rollResult events).
  //   - 'dice' — classic d6 roll via diceRoller. If the roll fails AND the
  //     DARE has `recoveryOnFail`, emit a recoveryActivated event to unlock
  //     the 2-4 recovery interactables in the current beat.
  // -----------------------------------------------------------------------
  if (action.verb === 'DARE' && target?.kind === 'interactable' && target.interactable.dare) {
    const dare = target.interactable.dare;
    const ctxId = action.targetId ?? 'dare';

    if (dare.kind === 'minigame') {
      // Pre-game turn: marker-flow trigger. The first time the player
      // commits the DARE the client sends no `minigameResult`; the engine
      // responds with a narrative hook + inline minigame-marker so the
      // player can read the setup and click to open the modal locally.
      if (action.minigameResult === undefined && action.targetId) {
        return emitPreGameTurn(
          session,
          skeleton,
          action,
          'ix',
          action.targetId,
          dare.minigame,
          turnNumber,
          initialBeatId,
        );
      }
      const level = (action.minigameResult ?? 'fail') as 'success' | 'partial' | 'fail';
      const branch =
        level === 'success' ? dare.onSuccess : level === 'partial' ? dare.onPartial : dare.onFail;

      const events: TurnEvent[] = [
        { type: 'minigameResolved', kind: dare.minigame.kind, outcome: level, context: ctxId },
      ];
      if (branch.narration) {
        const locale = pickSkeletonLocale(skeleton);
        let text =
          branch.narration[locale] ?? branch.narration.de ?? branch.narration.en ?? '';
        if (level === 'fail' && action.targetId) {
          const markerId = buildMinigameMarkerId('ix', action.targetId);
          const sep = text ? '\n\n' : '';
          text = `${text}${sep}[[${markerId}|${MINIGAME_CTA[locale].retry}]]`;
        }
        events.push({ type: 'narration', text });
      }
      events.push(...(branch.events as TurnEvent[]));

      return finalize(session, skeleton, action, events, turnNumber, initialBeatId);
    }

    // kind === 'dice'
    const rolled = rollDice(dare.difficulty, rng);
    const branch =
      rolled.level === 'success'
        ? dare.onSuccess
        : rolled.level === 'partial'
          ? dare.onPartial
          : dare.onFail;

    const events: TurnEvent[] = [
      { type: 'rollRequired', difficulty: dare.difficulty, context: ctxId },
      { type: 'rollResult', result: rolled.raw, level: rolled.level, context: ctxId },
    ];
    if (branch.narration) {
      events.push({
        type: 'narration',
        text: branch.narration.de ?? branch.narration.en ?? '',
      });
    }
    events.push(...(branch.events as TurnEvent[]));

    // Recovery: on fail, unlock the pre-gated recovery interactables.
    if (rolled.level === 'fail' && dare.recoveryOnFail?.activatesInteractableIds?.length) {
      events.push({
        type: 'recoveryActivated',
        interactableIds: dare.recoveryOnFail.activatesInteractableIds,
        augmentedCompletion: dare.recoveryOnFail.augmentedCompletion,
      });
    }

    return finalize(session, skeleton, action, events, turnNumber, initialBeatId);
  }

  // -----------------------------------------------------------------------
  // 5b. Verb-mismatch gate on interactables (code-only).
  //
  // If a verb doesn't fit the interactable (e.g. DARE on a wind-flavor
  // hotspot, GIVE on a stone, USE without a matching useCombination),
  // emit the build-time canned gate message instead of routing through
  // the LLM. Saves a turn-call per mismatch.
  //
  // LOOK is excluded — it always either falls through to LLM (no canned
  // text) or hit the LOOK-cache earlier. The mismatch path is for the
  // 5 "doing" verbs.
  // -----------------------------------------------------------------------
  if (
    target?.kind === 'interactable' &&
    action.verb !== 'LOOK' &&
    interactableMismatch(action, target.interactable)
  ) {
    return makeImmediateResult(session, skeleton, action, turnNumber, initialBeatId, [
      buildInteractableGateEvent(action.verb, target.interactable),
    ]);
  }

  // -----------------------------------------------------------------------
  // 5c. Self-fallback for no-target verbs (TALK / DARE outside COMBAT).
  //
  // Without this branch the frontend's "double-tap verb" gesture would
  // hit the generic LLM path for TALK / non-COMBAT DARE, where the LLM
  // improvises narration from inventory context — bypassing the
  // deterministic canned content in skeleton.playerSelf and (critically)
  // never emitting the knowledgeGained events that beat-completion
  // triggers depend on. Example: an adventure whose final beat requires
  // `magie_gerettet`, emitted only by playerSelf.dares[*].onSuccess, would
  // be unwinnable through the double-tap path.
  //
  // COMBAT-beat DARE is intentionally excluded — it has its own
  // no-target semantics handled in section 6 below (combat counter).
  // LOOK without target stays in the LLM path (Umsehen-Reveal of one
  // undiscovered hotspot).
  // -----------------------------------------------------------------------
  if (
    !action.targetId &&
    (action.verb === 'TALK' ||
      (action.verb === 'DARE' && (!currentBeat || !isCombatBeat(currentBeat))))
  ) {
    return processSelfAction(
      session,
      skeleton,
      { ...action, targetId: PLAYER_SELF_TARGET_ID },
      skeleton.playerSelf,
      turnNumber,
      initialBeatId,
      rng,
    );
  }

  // -----------------------------------------------------------------------
  // 6. COMBAT-beat DARE — code-driven counter + LLM narration
  // -----------------------------------------------------------------------
  if (action.verb === 'DARE' && currentBeat && isCombatBeat(currentBeat)) {
    const progress = session.beatProgress[currentBeat.id] ?? {
      successes: 0,
      attempts: 0,
      startedAt: new Date().toISOString(),
    };
    const rolled = rollDice(currentBeat.difficulty, rng);
    const { progress: newProgress, outcome } = applyCombatRoll(
      currentBeat,
      progress,
      rolled.level,
    );

    const events: TurnEvent[] = [
      { type: 'rollRequired', difficulty: currentBeat.difficulty, context: 'combat' },
      { type: 'rollResult', result: rolled.raw, level: rolled.level, context: 'combat' },
      {
        type: 'combatProgress',
        beatId: currentBeat.id,
        successDelta: rolled.level === 'success' ? 1 : 0,
        attemptDelta: 1,
      },
    ];

    let workState: AdventureSessionState = {
      ...session,
      beatProgress: { ...session.beatProgress, [currentBeat.id]: newProgress },
    };

    if (outcome === 'won') {
      events.push({
        type: 'npcStatusChange',
        npcId: currentBeat.opponentNpcId,
        status: 'defeated',
      });
      events.push({ type: 'beatCompleted', beatId: currentBeat.id });
      workState = applyBeatCompletion(workState, skeleton);
      // Last beat?
      const next = nextBeatAfter(currentBeat.id, skeleton);
      if (!next) {
        events.push({
          type: 'adventureEnded',
          outcome: 'won',
          finalNarration: skeleton.winCondition,
        });
      }
    } else if (outcome === 'lost') {
      events.push({
        type: 'knowledgeGained',
        factId: `combat_${currentBeat.id}_lost`,
        summary: {
          de: 'Der Gegner war zu stark. Vielleicht brauchst du etwas anderes.',
          en: 'The opponent was too strong. Maybe you need something else.',
        },
      });
    }

    // For COMBAT we still want LLM narration if available; otherwise
    // emit a generic placeholder. The LLM contributes ONLY the narration
    // text — never state events. Combat state mutations (npcStatusChange,
    // beatCompleted, adventureEnded) are emitted by code above based on
    // the dice roll outcome.
    if (llmCaller) {
      try {
        const llm = await llmCaller({
          skeleton,
          state: workState,
          action,
          rolls: [rolled],
          target,
          currentBeat,
          stuckHint: stuckHintLevel(workState.stuckTurns),
        });
        events.push({ type: 'narration', text: llm.narration });
      } catch (err) {
        logger.warn(`[${LOG_CTX}] LLM narration failed in combat`, {
          context: LOG_CTX,
          metadata: { err: (err as Error).message },
        });
      }
    } else {
      events.push({
        type: 'narration',
        text:
          rolled.level === 'success'
            ? 'Du triffst!'
            : rolled.level === 'partial'
              ? 'Knapp daneben.'
              : 'Der Schlag geht ins Leere.',
      });
    }

    return finalize(workState, skeleton, action, events, turnNumber, initialBeatId);
  }

  // -----------------------------------------------------------------------
  // 6b. TAKE fast-path — code-authoritative item pickup.
  //
  // TAKE has clear, deterministic semantics: if `resolveTarget` validated
  // the item is here and not already in inventory, the engine owns the
  // state mutation. Previously TAKE fell through to the generic LLM path,
  // making item pickup stochastic — the LLM had to remember to emit
  // `inventoryAdd`, and sometimes silently refused. The walkthrough
  // integration test surfaced this as a stuck-loop. Code-driven now,
  // matching the same authoritative pattern as COMBAT-counter and
  // BeatCompletionTrigger evaluation.
  // -----------------------------------------------------------------------
  if (action.verb === 'TAKE' && target?.kind === 'item') {
    const item = target.item;
    // Already owned → friendly no-op narration (no inventoryAdd, no gate).
    // resolveTarget marks owned items as `ok` for TAKE specifically so this
    // branch can take over from the generic gate message.
    if (session.inventory.includes(item.id)) {
      const itemNameDe = item.name?.de ?? item.id;
      const itemDescDe = item.description?.de ?? '';
      const narration = itemDescDe
        ? `Du hast ${itemNameDe} bereits dabei. ${itemDescDe}`
        : `Du hast ${itemNameDe} bereits dabei.`;
      return finalize(
        session,
        skeleton,
        action,
        [{ type: 'narration', text: narration }],
        turnNumber,
        initialBeatId,
      );
    }
    if (!item.pickupable) {
      return makeImmediateResult(session, skeleton, action, turnNumber, initialBeatId, [
        {
          type: 'gateBlocked',
          reason: 'notPickupable',
          message: {
            de: `Das kannst du nicht mitnehmen.`,
            en: `You can't take that.`,
          },
        },
      ]);
    }
    const itemNameDe = item.name?.de ?? item.id;
    const itemDescDe = item.description?.de ?? '';
    const narration = itemDescDe
      ? `Du nimmst ${itemNameDe} an dich. ${itemDescDe}`
      : `Du nimmst ${itemNameDe} an dich.`;
    return finalize(
      session,
      skeleton,
      action,
      [
        { type: 'narration', text: narration },
        { type: 'inventoryAdd', itemId: item.id },
      ],
      turnNumber,
      initialBeatId,
    );
  }

  // -----------------------------------------------------------------------
  // 7. Generic LLM path — TALK, free DARE, contextual LOOK without cache
  // -----------------------------------------------------------------------
  if (!llmCaller) {
    // No LLM available → return a neutral "not possible right now" message.
    return makeImmediateResult(session, skeleton, action, turnNumber, initialBeatId, [
      {
        type: 'narration',
        text:
          '(Diese Aktion ist gerade nicht möglich. Probier etwas anderes.)',
      },
    ]);
  }

  let workState = { ...session, stuckTurns: session.stuckTurns + 1 };
  try {
    const llm = await llmCaller({
      skeleton,
      state: workState,
      action,
      rolls: [],
      target,
      currentBeat,
      stuckHint: stuckHintLevel(workState.stuckTurns),
    });

    // The LLM contributes only narration text. State events (knowledgeGained,
    // npcStatusChange, inventoryAdd, locationChange, beatCompleted,
    // adventureEnded) are not part of the LLM contract — code in `finalize`
    // evaluates the beat's `completion` trigger against post-apply state to
    // detect beat-end and adventure-won; canned skeleton outcomes are the
    // exclusive source of state mutations from "soft" actions.
    const events: TurnEvent[] = [{ type: 'narration', text: llm.narration }];

    // LOOK-cache write-through for any narrative LOOK
    if (action.verb === 'LOOK' && action.targetId) {
      workState = {
        ...workState,
        lookCache: {
          ...workState.lookCache,
          [action.targetId]: { de: llm.narration, en: llm.narration },
        },
      };
    }

    return finalize(workState, skeleton, action, events, turnNumber, initialBeatId);
  } catch (err) {
    logger.error(`[${LOG_CTX}] LLM call failed`, {
      context: LOG_CTX,
      metadata: { err: (err as Error).message },
    });
    return makeImmediateResult(workState, skeleton, action, turnNumber, initialBeatId, [
      {
        type: 'narration',
        text:
          'Der Erzähler stockt — irgendetwas ist schiefgelaufen. Versuche es nochmal.',
      },
    ]);
  }
}

// ============================================================================
// Helpers
// ============================================================================

function makeImmediateResult(
  state: AdventureSessionState,
  skeleton: AdventureSkeleton,
  action: PlayerAction,
  turnNumber: number,
  initialBeatId: number,
  events: TurnEvent[],
): TurnResult {
  return finalize(state, skeleton, action, events, turnNumber, initialBeatId);
}

function finalize(
  state: AdventureSessionState,
  skeleton: AdventureSkeleton,
  action: PlayerAction,
  events: TurnEvent[],
  turnNumber: number,
  /**
   * The beat-id at the start of this turn (snapshotted in processTurn
   * before any state mutation). Used to compute the diff of newly-unlocked
   * locations against the post-turn beat. Combat paths advance the
   * beat-id on `workState` before reaching finalize, so we cannot rely
   * on `state.currentBeatId` as the "before" value.
   */
  initialBeatId: number,
): TurnResult {
  // Snapshot the plan BEFORE event application, so we can detect whether the
  // player's action moved the walkthrough forward. Used for the per-turn
  // stuckTurns recalibration (hint-system stuck reset).
  const reverseIndex = buildReverseIndex(skeleton);
  const planBefore = computeNextHint(skeleton, state, reverseIndex);

  let applied = applyEvents(state, skeleton, events);
  let appliedEvents = applied.appliedEvents;
  let newState = applied.newState;

  // ---- Stuck-counter recalibration based on plan-progress ----
  // The legacy reset only fires when a beat completes. With the walkthrough
  // engine we can do better: any state-delta that advances the canonical
  // plan-position (item added, knowledge gained, npc-status pivoted toward
  // its plan-target, location entered, combat success) counts as progress.
  // Increment of stuckTurns already happened on the LLM-path branch in
  // processTurn (and never happens for canned actions / combat) — here we
  // only need to opportunistically reset it.
  const planAfter = computeNextHint(skeleton, newState, reverseIndex);
  if (planMovedForward(planBefore, planAfter, appliedEvents)) {
    newState = { ...newState, stuckTurns: 0 };
  }

  // ---- Strict beat-completion check (code-authoritative) ----
  // After events are applied, evaluate the current beat's `completion`
  // trigger against the post-apply state. If the trigger fires, code emits
  // BeatCompletedEvent. The LLM no longer participates in beat-completion
  // decisions — its output is pure narration, state mutations come from
  // code-driven branches in processTurn and canned skeleton outcomes.
  const currentBeat = skeleton.beats.find((b) => b.id === newState.currentBeatId);
  const alreadyCompleted = appliedEvents.some((e) => e.type === 'beatCompleted');

  if (currentBeat && !alreadyCompleted) {
    // Single source of truth — same helper is called by /move/route.ts so
    // movement-driven beat advances stay in lock-step with turn-driven ones.
    // Recovery augmentation (active dice-DARE-fail blocker) is handled
    // internally by maybeAdvanceBeat.
    const adv = maybeAdvanceBeat(newState, skeleton);
    if (adv.advanced && adv.completionEvent) {
      appliedEvents = [...appliedEvents, adv.completionEvent];
      newState = adv.state;
      if (adv.endedEvent) {
        appliedEvents = [...appliedEvents, adv.endedEvent];
        applied = { ...applied, ended: 'won' };
      }
    }
  }

  const rawNarration = narrationFromEvents(appliedEvents);
  // Sanitise inline `[[id|displayText]]` markers: drop markup for ids
  // the skeleton doesn't actually contain (LLM-hallucinated or stale
  // ids). Valid ids stay marked-up for frontend hotspot rendering;
  // invalid ones collapse to plain displayText. The collected validIds
  // also feed the hotspot-discovery state.
  const { text: sanitisedNarration, validIds } = sanitizeMentionMarkers(
    rawNarration,
    skeleton,
  );
  // "Neuer Weg:" ("new path") pills: locations whose requiredBeatId was overcome
  // by this turn AND that are adjacent to the player's new location.
  // Engine-computed, no LLM contribution. Bug-defensive: canned
  // outcomes that emit BeatCompletedEvent without going through
  // applyBeatCompletion would leave newState.currentBeatId unchanged
  // — so we OR in the highest nextBeatId implied by any beatCompleted
  // event in appliedEvents.
  const effectiveNewBeatId = computeEffectiveNewBeatId(
    newState.currentBeatId,
    appliedEvents,
    skeleton,
  );
  const newlyUnlockedLocations = computeNewlyUnlockedLocations(
    skeleton,
    initialBeatId,
    effectiveNewBeatId,
    newState.currentLocationId,
  );
  const entry = {
    turnNumber,
    beatId: newState.currentBeatId,
    verb: action.verb,
    targetId: action.targetId,
    // 4000-char budget — UI renders this directly as the primary scene text.
    narrationSnippet: sanitisedNarration.slice(0, 4000),
    events: appliedEvents,
    timestamp: new Date().toISOString(),
    // Snapshot of where this turn happened. Drives the "old turns
    // are only clickable when their locationId matches the current one"
    // rule. We use newState (post-event-apply) so a turn that contained
    // a locationChange event records the destination — matches the
    // current-location pill the player sees right after the turn lands.
    locationId: newState.currentLocationId,
    ...(newlyUnlockedLocations.length
      ? { newlyUnlockedLocations }
      : {}),
  };

  const withLog = appendTurnEntry(newState, entry);

  // Auto-discover interactables the player has now encountered.
  // Source ids: validated marker-ids from the sanitised narration + a direct
  // interactable target the player clicked (TAKE/USE/DARE on an interactable
  // counts as having discovered it). Items / NPCs / player-self don't go
  // into this map — only interactable hotspots, because the "Umsehen"
  // ("look around") reveal logic operates per location.
  const discovered = collectDiscoveredInteractableIds(
    skeleton,
    newState.currentLocationId,
    validIds,
    action.targetId,
  );
  const stateWithDiscovery = mergeDiscoveredInteractables(
    withLog,
    newState.currentLocationId,
    discovered,
  );

  return {
    events: appliedEvents,
    newState: stateWithDiscovery,
    ended: applied.ended,
  };
}

function stuckHintLevel(stuckTurns: number): 0 | 1 | 2 | 3 {
  if (stuckTurns >= 8) return 3;
  if (stuckTurns >= 5) return 2;
  if (stuckTurns >= 3) return 1;
  return 0;
}

// ============================================================================
// Newly-unlocked-location pill computation.
//
// Pills appear when a location's `requiredBeatId` is crossed by the
// turn's beat progression AND the location is adjacent to the player's
// new position (via `connectionIds`). Engine-computed, deterministic —
// no LLM contribution. Entity mentions inside narration go through the
// inline-marker sanitiser in inlineMentions.ts (see finalize()).
// ============================================================================

/**
 * Highest effective beat-id this turn produced.
 *
 * Bug-defensive: canned outcomes can include `BeatCompletedEvent`
 * directly in their `events[]` array. `applyEvents` acknowledges those
 * but does NOT call `applyBeatCompletion` for them — finalize's
 * subsequent `alreadyCompleted` short-circuit then skips the standard
 * beat-completion path entirely. Result: `newState.currentBeatId`
 * stays at the pre-turn value even though the beat is logically done.
 *
 * To make the diff robust to this latent issue we OR in the highest
 * nextBeatId implied by any `beatCompleted` event in `appliedEvents`.
 * TODO: make `applyBeatCompletion` idempotent so this workaround can go.
 */
export function computeEffectiveNewBeatId(
  postApplyBeatId: number,
  appliedEvents: readonly TurnEvent[],
  skeleton: AdventureSkeleton,
): number {
  let best = postApplyBeatId;
  for (const e of appliedEvents) {
    if (e.type !== 'beatCompleted') continue;
    const explicitNext = e.nextBeatId;
    const inferredNext = nextBeatAfter(e.beatId, skeleton)?.id;
    const candidate = explicitNext ?? inferredNext;
    if (typeof candidate === 'number' && candidate > best) best = candidate;
  }
  return best;
}

/**
 * Returns the ids of skeleton locations that became newly reachable in
 * this turn — i.e. locations whose `requiredBeatId` is strictly greater
 * than `initialBeatId` and at most `effectiveNewBeatId`, AND that are
 * adjacent to `currentLocationId` via the skeleton's `connectionIds`
 * graph. Self-references to the current location are filtered out.
 */
export function computeNewlyUnlockedLocations(
  skeleton: AdventureSkeleton,
  initialBeatId: number,
  effectiveNewBeatId: number,
  currentLocationId: string,
): string[] {
  if (effectiveNewBeatId <= initialBeatId) return [];
  const currentLocation = skeleton.locations.find(
    (l) => l.id === currentLocationId,
  );
  if (!currentLocation) return [];
  const adjacentIds = new Set(currentLocation.connectionIds);
  const out: string[] = [];
  for (const loc of skeleton.locations) {
    if (loc.id === currentLocationId) continue;
    if (!adjacentIds.has(loc.id)) continue;
    if (typeof loc.requiredBeatId !== 'number') continue;
    if (loc.requiredBeatId > initialBeatId && loc.requiredBeatId <= effectiveNewBeatId) {
      out.push(loc.id);
    }
  }
  return out;
}

// ============================================================================
// Verb-mismatch gate helpers
// ============================================================================

/**
 * Returns true when the verb has no code-driven outcome on this
 * interactable. The earlier checks already handled canned-LOOK and
 * canned-USE-combination matches — anything still arriving here means
 * the verb doesn't fit.
 *
 *   TAKE / GIVE         → interactables aren't pickupable / receivable
 *   TALK                → interactables don't speak
 *   DARE without dare   → no branched outcome to apply
 *   USE without matching secondaryTargetId → no combination to fire
 */
function interactableMismatch(
  action: PlayerAction,
  interactable: Interactable,
): boolean {
  switch (action.verb) {
    case 'TAKE':
    case 'GIVE':
    case 'TALK':
      return true;
    case 'DARE':
      return !interactable.dare;
    case 'USE':
      if (!action.secondaryTargetId) return true;
      const map = interactable.useCombinations;
      return !map || !map[action.secondaryTargetId];
    default:
      return false;
  }
}

// ============================================================================
// discoveredInteractables helpers
// ============================================================================

function collectDiscoveredInteractableIds(
  skeleton: AdventureSkeleton,
  locationId: string,
  mentionedEntityIds: readonly string[],
  targetId: string | undefined,
): string[] {
  const location = skeleton.locations.find((l) => l.id === locationId);
  if (!location) return [];
  const interactableIds = new Set(location.interactables.map((i) => i.id));
  const collected = new Set<string>();
  for (const id of mentionedEntityIds) {
    if (interactableIds.has(id)) collected.add(id);
  }
  if (targetId && interactableIds.has(targetId)) collected.add(targetId);
  return Array.from(collected);
}

function mergeDiscoveredInteractables(
  state: AdventureSessionState,
  locationId: string,
  newlyDiscovered: readonly string[],
): AdventureSessionState {
  if (newlyDiscovered.length === 0) return state;
  const existing = state.discoveredInteractables[locationId] ?? [];
  const merged = Array.from(new Set([...existing, ...newlyDiscovered]));
  if (merged.length === existing.length) return state;
  return {
    ...state,
    discoveredInteractables: {
      ...state.discoveredInteractables,
      [locationId]: merged,
    },
  };
}

function buildInteractableGateEvent(
  verb: Verb,
  interactable: Interactable,
): TurnEvent {
  const overrideMap = interactable.gateOverrides ?? {};
  const verbOverride =
    verb === 'TAKE' ? overrideMap.TAKE
      : verb === 'GIVE' ? overrideMap.GIVE
      : verb === 'TALK' ? overrideMap.TALK
      : verb === 'DARE' ? overrideMap.DARE
      : verb === 'USE'  ? overrideMap.USE
      : undefined;
  const message = verbOverride ?? interactable.defaultGateMessage ?? {
    de: 'Damit kannst du hier nichts anfangen.',
    en: "That doesn't seem to do anything.",
  };
  return { type: 'gateBlocked', reason: 'wrongLocation', message };
}

// ============================================================================
// Self-Action handler — pure-code branch for LOOK/TALK/DARE/USE
// against the player character. TAKE/GIVE return gate-blocked.
//
// All paths return immediately with finalize() — no LLM call.
// ============================================================================

function processSelfAction(
  state: AdventureSessionState,
  skeleton: AdventureSkeleton,
  action: PlayerAction,
  playerSelf: AdventurePlayerSelf,
  turnNumber: number,
  initialBeatId: number,
  rng: Rng,
): TurnResult {
  switch (action.verb) {
    case 'LOOK': {
      // Canned introspection text. We don't write to lookCache because
      // the cache is keyed by skeleton-id and the self-sentinel collides
      // with nothing else — repeated LOOK self stays cheap anyway.
      if ('text' in playerSelf.look) {
        const narration =
          playerSelf.look.text.de ?? playerSelf.look.text.en ?? '';
        return makeImmediateResult(state, skeleton, action, turnNumber, initialBeatId, [
          { type: 'narration', text: narration },
        ]);
      }
      // llmFallback look — defer to LLM via the generic path. Encode as a
      // gate so the caller doesn't accidentally retry: BUILD should always
      // produce a canned text for playerSelf.look.
      return makeImmediateResult(state, skeleton, action, turnNumber, initialBeatId, [
        gateBlockedNoSelfContent(),
      ]);
    }

    case 'TALK': {
      const seed = pickMatchingTrigger(playerSelf.talkSeeds ?? [], state);
      if (!seed) {
        return makeImmediateResult(state, skeleton, action, turnNumber, initialBeatId, [
          {
            type: 'narration',
            text: pickFromLocale(
              { de: 'Du hörst in dich hinein, doch es ist still.', en: 'You listen to yourself, but it is quiet.' },
            ),
          },
        ]);
      }
      const events: TurnEvent[] = [
        {
          type: 'narration',
          text: seed.response.de ?? seed.response.en ?? '',
        },
      ];
      if (seed.revealsKnowledge) {
        events.push({
          type: 'knowledgeGained',
          factId: seed.revealsKnowledge.id,
          summary: seed.revealsKnowledge.summary,
        });
      }
      return finalize(state, skeleton, action, events, turnNumber, initialBeatId);
    }

    case 'DARE': {
      const dare = pickMatchingTrigger(playerSelf.dares ?? [], state);
      if (!dare) {
        return makeImmediateResult(state, skeleton, action, turnNumber, initialBeatId, [
          {
            type: 'narration',
            text: pickFromLocale(
              { de: 'Du sammelst dich, doch dir fehlt der Mut zum Sprung.', en: 'You steady yourself but cannot summon the leap.' },
            ),
          },
        ]);
      }
      const ctxId = `self:${dare.id}`;

      if (dare.kind === 'minigame') {
        // Pre-game turn for the playerSelf flow — same marker pattern as
        // the interactable path, just with `self:<dareId>` as context.
        if (action.minigameResult === undefined) {
          return emitPreGameTurn(
            state,
            skeleton,
            action,
            'self',
            dare.id,
            dare.minigame,
            turnNumber,
            initialBeatId,
          );
        }
        const level = (action.minigameResult ?? 'fail') as 'success' | 'partial' | 'fail';
        const branch =
          level === 'success' ? dare.onSuccess : level === 'partial' ? dare.onPartial : dare.onFail;
        const events: TurnEvent[] = [
          { type: 'minigameResolved', kind: dare.minigame.kind, outcome: level, context: ctxId },
        ];
        pushOutcome(
          events,
          branch,
          level === 'fail' ? { contextType: 'self', contextId: dare.id } : undefined,
          skeleton,
        );
        return finalize(state, skeleton, action, events, turnNumber, initialBeatId);
      }

      // kind === 'dice'
      const rolled = rollDice(dare.difficulty, rng);
      const branch =
        rolled.level === 'success'
          ? dare.onSuccess
          : rolled.level === 'partial'
            ? dare.onPartial
            : dare.onFail;
      const events: TurnEvent[] = [
        { type: 'rollRequired', difficulty: dare.difficulty, context: ctxId },
        { type: 'rollResult', result: rolled.raw, level: rolled.level, context: ctxId },
      ];
      pushOutcome(events, branch);
      if (rolled.level === 'fail' && dare.recoveryOnFail?.activatesInteractableIds?.length) {
        events.push({
          type: 'recoveryActivated',
          interactableIds: dare.recoveryOnFail.activatesInteractableIds,
        });
      }
      return finalize(state, skeleton, action, events, turnNumber, initialBeatId);
    }

    case 'USE': {
      if (!action.secondaryTargetId) {
        return makeImmediateResult(state, skeleton, action, turnNumber, initialBeatId, [
          {
            type: 'narration',
            text: pickFromLocale(
              { de: 'Was möchtest du an dir benutzen?', en: 'What do you want to use on yourself?' },
            ),
          },
        ]);
      }
      const outcome = playerSelf.useCombinations?.[action.secondaryTargetId];
      if (!outcome) {
        return makeImmediateResult(state, skeleton, action, turnNumber, initialBeatId, [
          gateBlockedSelfUseMismatch(action.secondaryTargetId),
        ]);
      }
      const events: TurnEvent[] = [];
      pushOutcome(events, outcome);
      return finalize(state, skeleton, action, events, turnNumber, initialBeatId);
    }

    case 'TAKE':
    case 'GIVE': {
      return makeImmediateResult(state, skeleton, action, turnNumber, initialBeatId, [
        {
          type: 'gateBlocked',
          reason: 'wrongLocation',
          message: action.verb === 'TAKE'
            ? { de: 'Dich selbst kannst du nicht aufheben.', en: 'You cannot pick yourself up.' }
            : { de: 'Dir selbst hast du nichts zu geben — zumindest nicht so.', en: 'You have nothing to give yourself — not like that.' },
        },
      ]);
    }
  }
}

/** Pick the first entry whose triggerCondition is satisfied by `state`. */
function pickMatchingTrigger<
  T extends {
    triggerCondition?: { currentBeatId?: number; requiredKnowledge?: string[] };
  },
>(entries: readonly T[], state: AdventureSessionState): T | undefined {
  for (const entry of entries) {
    const t = entry.triggerCondition;
    if (!t) return entry;
    if (t.currentBeatId !== undefined && t.currentBeatId !== state.currentBeatId) continue;
    if (t.requiredKnowledge && t.requiredKnowledge.length > 0) {
      const have = new Set(state.knowledgeGained.map((k) => k.id));
      if (!t.requiredKnowledge.every((k) => have.has(k))) continue;
    }
    return entry;
  }
  return undefined;
}

function pushOutcome(
  events: TurnEvent[],
  outcome: ActionOutcome,
  retryMarker?: { contextType: 'ix' | 'self'; contextId: string },
  skeleton?: AdventureSkeleton,
): void {
  if (retryMarker) {
    // Minigame-fail path: append a retry marker so the player can click
    // to re-open the modal. Locale comes from the skeleton (single-locale
    // by build convention) so the CTA matches the rest of the narration.
    const locale = skeleton ? pickSkeletonLocale(skeleton) : 'de';
    const baseText = outcome.narration
      ? outcome.narration[locale] ?? outcome.narration.de ?? outcome.narration.en ?? ''
      : '';
    const markerId = buildMinigameMarkerId(retryMarker.contextType, retryMarker.contextId);
    const sep = baseText ? '\n\n' : '';
    events.push({
      type: 'narration',
      text: `${baseText}${sep}[[${markerId}|${MINIGAME_CTA[locale].retry}]]`,
    });
  } else if (outcome.narration) {
    events.push({
      type: 'narration',
      text: outcome.narration.de ?? outcome.narration.en ?? '',
    });
  }
  events.push(...(outcome.events as TurnEvent[]));
}

/**
 * Skeletons are single-locale by build convention — exactly one of the
 * LocaleString fields is populated. Pick the locale by sniffing the
 * canonical `winCondition` (always present) and falling back to 'de'.
 */
function pickSkeletonLocale(skeleton: AdventureSkeleton): 'de' | 'en' {
  if (skeleton.winCondition?.de) return 'de';
  if (skeleton.winCondition?.en) return 'en';
  if (skeleton.playerSelf?.name?.de) return 'de';
  if (skeleton.playerSelf?.name?.en) return 'en';
  return 'de';
}

/**
 * Emit a pre-game narration turn carrying the minigame's `narrativeHook`
 * (stripped of any entity markers — they'd compete with the click target)
 * plus a single inline-marker `[[minigame:<type>:<id>|CTA]]` that opens
 * the modal locally on the next client click. No state mutations, no
 * `minigameResolved` event — that comes on the resolve-turn.
 *
 * Hook fallback: when the build pass didn't generate a narrativeHook
 * for this minigame, we emit a generic per-locale string so the player
 * always sees a coherent setup beat.
 */
function emitPreGameTurn(
  session: AdventureSessionState,
  skeleton: AdventureSkeleton,
  action: PlayerAction,
  contextType: 'ix' | 'self',
  contextId: string,
  minigame: MiniGameConfig,
  turnNumber: number,
  initialBeatId: number,
): TurnResult {
  const locale = pickSkeletonLocale(skeleton);
  const rawHook =
    minigame.narrativeHook?.[locale] ??
    minigame.narrativeHook?.de ??
    minigame.narrativeHook?.en ??
    FALLBACK_MINIGAME_HOOK[locale];
  const intro = stripMentionMarkers(rawHook);
  const markerId = buildMinigameMarkerId(contextType, contextId);
  const sep = intro ? '\n\n' : '';
  const text = `${intro}${sep}[[${markerId}|${MINIGAME_CTA[locale].start}]]`;
  const events: TurnEvent[] = [{ type: 'narration', text }];
  return finalize(session, skeleton, action, events, turnNumber, initialBeatId);
}

function pickFromLocale(rec: { de: string; en: string }): string {
  return rec.de;
}

function gateBlockedNoSelfContent(): TurnEvent {
  return {
    type: 'gateBlocked',
    reason: 'wrongLocation',
    message: {
      de: 'Du fühlst dich gerade nicht in der Lage, dich selbst zu betrachten.',
      en: 'You don\'t feel up to looking at yourself right now.',
    },
  };
}

function gateBlockedSelfUseMismatch(itemId: string): TurnEvent {
  return {
    type: 'gateBlocked',
    reason: 'requiredItem',
    message: {
      de: `Mit "${itemId}" kannst du an dir nichts ausrichten.`,
      en: `Using "${itemId}" on yourself does nothing.`,
    },
  };
}

interface TargetResolutionOk {
  ok: true;
  target?: ResolvedTarget;
}
/**
 * Why `resolveTarget` rejected the action. Drives the canned gate
 * message the caller emits — distinguishes "skeleton doesn't know this
 * id" from "skeleton knows it, but the precondition for this verb is
 * not met". Each non-unknown reason carries the entity's display name
 * so the message can address it ("Marit ist hier nicht zu sehen.",
 * "Marit isn't here.") rather than echoing the raw id.
 */
type ResolutionReason = 'unknown' | 'wrongLocation' | 'notInInventory';
interface TargetResolutionErr {
  ok: false;
  reason: ResolutionReason;
  /** DE display name for canned message rendering. Omitted for `unknown`. */
  entityName?: string;
}
type TargetResolution = TargetResolutionOk | TargetResolutionErr;

function resolveTarget(
  state: AdventureSessionState,
  skeleton: AdventureSkeleton,
  action: PlayerAction,
): TargetResolution {
  // Some actions don't need a target (LOOK without target = look around)
  if (!action.targetId) {
    return { ok: true };
  }

  // Player-Self sentinel — frontend sends PLAYER_SELF_TARGET_ID when the
  // user clicks their own avatar. skeleton.playerSelf is schema-required,
  // so the lookup always succeeds.
  if (action.targetId === PLAYER_SELF_TARGET_ID) {
    return { ok: true, target: { kind: 'self', playerSelf: skeleton.playerSelf } };
  }

  const currentLocation = skeleton.locations.find(
    (l) => l.id === state.currentLocationId,
  );

  // Item — must be in inventory (for USE/GIVE) or in current location (for TAKE)
  const item = skeleton.items.find((i) => i.id === action.targetId);
  if (item) {
    const itemName = item.name?.de ?? item.id;
    if (action.verb === 'TAKE') {
      // Already owned → still "ok"; the TAKE fast-path detects the
      // duplicate inventory entry and emits a friendly no-op narration
      // instead of a generic gate-blocked message.
      if (state.inventory.includes(item.id)) {
        return { ok: true, target: { kind: 'item', item } };
      }
      if (item.initialLocation === state.currentLocationId) {
        return { ok: true, target: { kind: 'item', item } };
      }
      return { ok: false, reason: 'wrongLocation', entityName: itemName };
    }
    if (state.inventory.includes(item.id)) {
      return { ok: true, target: { kind: 'item', item } };
    }
    return { ok: false, reason: 'notInInventory', entityName: itemName };
  }

  // NPC — must be in current location
  const npc = skeleton.npcs.find((n) => n.id === action.targetId);
  if (npc) {
    if (currentLocation?.npcIds.includes(npc.id)) {
      return { ok: true, target: { kind: 'npc', npc } };
    }
    return {
      ok: false,
      reason: 'wrongLocation',
      entityName: npc.name?.de ?? npc.id,
    };
  }

  // Interactable — must be in current location.
  if (currentLocation) {
    const interactable = currentLocation.interactables.find(
      (i) => i.id === action.targetId,
    );
    if (interactable) {
      return {
        ok: true,
        target: { kind: 'interactable', interactable, location: currentLocation },
      };
    }
  }
  // Interactable in a different location — wrongLocation rather than
  // unknown. Inline markers from earlier scenes can reference these.
  for (const loc of skeleton.locations) {
    if (loc.id === currentLocation?.id) continue;
    const found = loc.interactables.find((i) => i.id === action.targetId);
    if (found) {
      return {
        ok: false,
        reason: 'wrongLocation',
        entityName: found.name?.de ?? found.id,
      };
    }
  }

  // Location — only meaningful for LOOK at a connected location
  const location = skeleton.locations.find((l) => l.id === action.targetId);
  if (location) {
    if (
      currentLocation?.connectionIds.includes(location.id) ||
      location.id === state.currentLocationId
    ) {
      return { ok: true, target: { kind: 'location', location } };
    }
    return {
      ok: false,
      reason: 'wrongLocation',
      entityName: location.name?.de ?? location.id,
    };
  }

  return { ok: false, reason: 'unknown' };
}

/**
 * Build the canned gate message for a resolveTarget failure. DE-biased
 * like the rest of the engine; EN provided as fallback when the route
 * forwards a non-DE locale at a later refactor.
 */
function buildResolutionGateEvent(
  resolution: TargetResolutionErr,
  action: PlayerAction,
): TurnEvent {
  const name = resolution.entityName?.trim() || action.targetId || '?';
  switch (resolution.reason) {
    case 'wrongLocation':
      return {
        type: 'gateBlocked',
        reason: 'wrongLocation',
        message: {
          de: `${name} ist hier nicht zu sehen.`,
          en: `${name} isn't here.`,
        },
      };
    case 'notInInventory':
      // Reformulated to avoid German accusative declension issues — "Du hast Der
      // Pfeifer nicht dabei" is grammatically wrong (needs "den"). A nominative
      // subject + "ist nicht in deinem Inventar" ("is not in your inventory")
      // works for every gender.
      return {
        type: 'gateBlocked',
        reason: 'notInInventory',
        message: {
          de: `${name} ist nicht in deinem Inventar.`,
          en: `${name} is not in your inventory.`,
        },
      };
    case 'unknown':
    default:
      return {
        type: 'gateBlocked',
        reason: 'unknownTarget',
        message: {
          de: `Hier ist nichts mit diesem Namen: "${action.targetId ?? '(?)'}"`,
          en: `There is nothing called "${action.targetId ?? '(?)'}" here.`,
        },
      };
  }
}

/** Verbs accepting no target ("look around"). */
export const VERB_REQUIRES_TARGET: Record<Verb, boolean> = {
  LOOK: false,
  TALK: true,
  TAKE: true,
  GIVE: true,
  USE: true,
  DARE: true,
};
