/**
 * Event Applier
 *
 * Apply a list of TurnEvents from the LLM (or canned action outcome) to
 * the current session state, returning new state. ALL events are
 * validated against the AdventureSkeleton — LLM-emitted IDs (itemId,
 * npcId, locationId) MUST exist in the skeleton or are dropped silently
 * with a warning.
 *
 * Pure function: takes state + events, returns new state. No side
 * effects, no DB calls — the orchestrator persists the result.
 */

import type {
  AdventureSessionState,
  AdventureSkeleton,
  TurnEvent,
  TurnEntry,
  NPCStatus,
  AdventureMood,
  KnowledgeFact,
} from '@/shared/types/adventure.types';
import { logger } from '@/lib/logging';

const LOG_CTX = 'eventApplier';

interface ApplyEventsResult {
  newState: AdventureSessionState;
  appliedEvents: TurnEvent[];
  droppedEvents: Array<{ event: TurnEvent; reason: string }>;
  /** True when an AdventureEnded event was applied (orchestrator finalises session). */
  ended: 'won' | 'lost' | null;
}

export function applyEvents(
  state: AdventureSessionState,
  skeleton: AdventureSkeleton,
  events: TurnEvent[],
): ApplyEventsResult {
  let s = state;
  const applied: TurnEvent[] = [];
  const dropped: Array<{ event: TurnEvent; reason: string }> = [];
  let ended: 'won' | 'lost' | null = null;

  const itemIds = new Set(skeleton.items.map((i) => i.id));
  const npcIds = new Set(skeleton.npcs.map((n) => n.id));
  const locationIds = new Set(skeleton.locations.map((l) => l.id));
  const beatIds = new Set(skeleton.beats.map((b) => b.id));

  for (const event of events) {
    switch (event.type) {
      case 'narration':
        // Pure annotation — handled at turnEngine layer (composing turnLog)
        applied.push(event);
        break;

      case 'inventoryAdd':
        if (!itemIds.has(event.itemId)) {
          dropped.push({ event, reason: `item not in skeleton: ${event.itemId}` });
          logger.warn(`[${LOG_CTX}] LLM tried to add unknown item`, {
            context: LOG_CTX,
            metadata: { itemId: event.itemId },
          });
          break;
        }
        if (s.inventory.includes(event.itemId)) {
          // Already have it — no-op, not an error
          break;
        }
        s = { ...s, inventory: [...s.inventory, event.itemId] };
        applied.push(event);
        break;

      case 'inventoryRemove':
        if (!s.inventory.includes(event.itemId)) {
          dropped.push({ event, reason: `item not in inventory: ${event.itemId}` });
          break;
        }
        s = {
          ...s,
          inventory: s.inventory.filter((id) => id !== event.itemId),
        };
        applied.push(event);
        break;

      case 'knowledgeGained': {
        // Knowledge facts are emergent — LLM can mint new ones freely.
        // De-dup by factId.
        const exists = s.knowledgeGained.some((k) => k.id === event.factId);
        if (exists) break;
        const fact: KnowledgeFact = {
          id: event.factId,
          summary: event.summary,
          gainedAt: new Date().toISOString(),
        };
        s = { ...s, knowledgeGained: [...s.knowledgeGained, fact] };
        applied.push(event);
        break;
      }

      case 'npcStatusChange':
        if (!npcIds.has(event.npcId)) {
          dropped.push({ event, reason: `npc not in skeleton: ${event.npcId}` });
          break;
        }
        s = {
          ...s,
          npcStatuses: { ...s.npcStatuses, [event.npcId]: event.status },
        };
        applied.push(event);
        break;

      case 'locationChange': {
        if (!locationIds.has(event.locationId)) {
          dropped.push({
            event,
            reason: `location not in skeleton: ${event.locationId}`,
          });
          break;
        }
        const target = skeleton.locations.find((l) => l.id === event.locationId);
        if (!target) {
          dropped.push({ event, reason: `location lookup failed: ${event.locationId}` });
          break;
        }
        const currentLoc = skeleton.locations.find((l) => l.id === s.currentLocationId);
        // Symmetric connectivity check: accept either direction of the
        // edge. The build-map LLM occasionally emits one-way edges (A → B
        // without the reverse B → A). The skeletonPostProcessor's
        // `symmetriseConnections` pass normally fills the gap before
        // persistence, but the engine must not depend on that pass having
        // run — if a session is restored from an older persisted skeleton
        // (pre-fix) the runtime check must still admit moves the validator
        // + walkthroughEngine already accept (both treat the graph as
        // undirected via reverse-edge BFS).
        const isDirectConnection =
          (currentLoc?.connectionIds.includes(target.id) ?? false) ||
          target.connectionIds.includes(s.currentLocationId);
        const isVisitedJump = s.visitedLocations?.includes(target.id) ?? false;
        if (!isDirectConnection && !isVisitedJump && s.currentLocationId !== target.id) {
          dropped.push({
            event,
            reason: `connection not allowed from ${s.currentLocationId} to ${target.id}`,
          });
          break;
        }
        if (target.requiredBeatId && target.requiredBeatId > s.currentBeatId) {
          dropped.push({
            event,
            reason: `location ${target.id} locked until beat ${target.requiredBeatId}`,
          });
          break;
        }
        const visited = s.visitedLocations ?? [];
        s = {
          ...s,
          currentLocationId: target.id,
          visitedLocations: visited.includes(target.id) ? visited : [...visited, target.id],
        };
        applied.push(event);
        break;
      }

      case 'beatCompleted': {
        if (!beatIds.has(event.beatId)) {
          dropped.push({ event, reason: `beat not in skeleton: ${event.beatId}` });
          break;
        }
        // Caller (turnEngine) handles the actual beat transition via
        // beatProgression.applyBeatCompletion — eventApplier just acks.
        applied.push(event);
        break;
      }

      case 'combatProgress': {
        if (!beatIds.has(event.beatId)) {
          dropped.push({ event, reason: `beat not in skeleton: ${event.beatId}` });
          break;
        }
        // turnEngine drives combat progress directly via beatProgression.
        // Accept the event but don't double-apply.
        applied.push(event);
        break;
      }

      case 'moodChange': {
        const validMoods: AdventureMood[] = [
          'peaceful',
          'tense',
          'mysterious',
          'dangerous',
        ];
        if (!validMoods.includes(event.mood)) {
          dropped.push({ event, reason: `invalid mood: ${event.mood}` });
          break;
        }
        s = { ...s, currentMood: event.mood };
        applied.push(event);
        break;
      }

      case 'sfx':
        // SFX is render-only — applied state-wise as a marker, the
        // client picks it up from the turn response.
        applied.push(event);
        break;

      case 'gateBlocked':
        // Engine-injected. Pass through.
        applied.push(event);
        break;

      case 'adventureEnded':
        ended = event.outcome === 'won' ? 'won' : 'lost';
        applied.push(event);
        break;

      // Roll events bypass eventApplier — they come from diceRoller via turnEngine
      case 'rollRequired':
      case 'rollResult':
        applied.push(event);
        break;

      // Mini-game resolution is an annotation event — actual state mutations
      // (inventory, knowledge, etc.) come from the resolved DARE branch's events.
      case 'minigameResolved':
        applied.push(event);
        break;

      // Recovery activation — unlocks pre-gated interactables in the current
      // beat. Mutates session state by appending to activeRecoveryInteractableIds.
      // If the event carries an augmentedCompletion, persist it so the beat-
      // completion check ANDs it with the normal trigger until the beat ends.
      case 'recoveryActivated': {
        const existing = s.activeRecoveryInteractableIds ?? [];
        const next = new Set<string>([...existing, ...event.interactableIds]);
        s = {
          ...s,
          activeRecoveryInteractableIds: Array.from(next),
          activeRecoveryAugmentedCompletion:
            event.augmentedCompletion ?? s.activeRecoveryAugmentedCompletion,
        };
        applied.push(event);
        break;
      }

      default: {
        // Exhaustive check
        const _exhaustive: never = event;
        void _exhaustive;
      }
    }
  }

  return { newState: s, appliedEvents: applied, droppedEvents: dropped, ended };
}

/**
 * Add a TurnEntry to the session log. Caps the log at the most-recent N
 * entries — older entries are dropped (the LLM gets them from a
 * separate summary in future iterations).
 *
 * Dedup-on-append: if the new entry is a verbatim repeat of the previous
 * entry (same verb + target + narration text), it's silently dropped.
 * This catches the minigame fail-loop pattern — player keeps failing the
 * same DARE, server keeps emitting the same `dare.onFail.narration` +
 * retry marker, chat would otherwise accumulate identical blocks. The
 * existing retry marker from the prior entry stays clickable, so the
 * player's interaction surface is unchanged.
 */
const MAX_TURN_LOG_ENTRIES = 30;

function isVerbatimRepeat(prev: TurnEntry, next: TurnEntry): boolean {
  return (
    prev.verb === next.verb &&
    prev.targetId === next.targetId &&
    prev.narrationSnippet === next.narrationSnippet
  );
}

export function appendTurnEntry(
  state: AdventureSessionState,
  entry: TurnEntry,
): AdventureSessionState {
  const last = state.turnLog[state.turnLog.length - 1];
  if (last && isVerbatimRepeat(last, entry)) {
    return state;
  }
  const log = [...state.turnLog, entry];
  const trimmed =
    log.length > MAX_TURN_LOG_ENTRIES
      ? log.slice(log.length - MAX_TURN_LOG_ENTRIES)
      : log;
  return { ...state, turnLog: trimmed };
}

/**
 * Helper: extract narration text from an event list (for UI + turn log).
 */
export function narrationFromEvents(
  events: TurnEvent[],
  locale: 'de' | 'en' = 'de',
): string {
  const parts: string[] = [];
  for (const e of events) {
    if (e.type === 'narration') {
      parts.push(e.text);
    } else if (e.type === 'gateBlocked') {
      // gateBlocked carries a locale-keyed message that is the only
      // user-visible feedback for the failed action. Without surfacing
      // it here the UI renders a blank turn-log entry and the player
      // perceives "nothing happened".
      const msg = e.message?.[locale] ?? e.message?.de ?? e.message?.en ?? '';
      if (msg) parts.push(msg);
    }
  }
  return parts.join('\n').trim();
}

/**
 * Helper: validate that all DARE roll-result events have a matching
 * rollRequired event. Mismatch → LLM is hallucinating rolls.
 */
export function validateRollPairs(events: TurnEvent[]): {
  ok: boolean;
  unmatched: Array<TurnEvent>;
} {
  const requests = events.filter((e) => e.type === 'rollRequired').length;
  const results = events.filter((e) => e.type === 'rollResult').length;
  if (requests !== results) {
    return {
      ok: false,
      unmatched: events.filter(
        (e) => e.type === 'rollRequired' || e.type === 'rollResult',
      ),
    };
  }
  return { ok: true, unmatched: [] };
}
