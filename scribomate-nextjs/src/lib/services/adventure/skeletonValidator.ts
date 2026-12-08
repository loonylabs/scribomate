/**
 * Skeleton Validator — deterministic, code-only.
 *
 * Replaces the previous LLM-based `validate-skeleton` use case. The
 * Solvability rules the LLM was asked to enforce are pure graph/constraint
 * checks — moving them into code makes them:
 *   - deterministic (no sampling lottery; same input → same verdict)
 *   - free (no tokens, no retries)
 *   - fast (<1ms vs. ~15s per LLM call)
 *   - testable with fixed inputs
 *   - structured (deadlocks carry typed metadata, not free-text strings)
 *
 * Rules enforced — keep in sync with `assembleSkeleton`'s implicit contract:
 *   1. Critical items reachable BEFORE the beat that needs them
 *      (start-beat items: must be at startLocation or with an NPC there).
 *   2. All locations reachable from startLocationId via connectionIds
 *      once all gates are open.
 *   3. (covered by Rule 1 — beat-ordering is sequential by id.)
 *   4. Combat-beat requiredItems must be findable in PRIOR beats.
 *   5. NPCs must be placed in some Location.npcIds — no orphans.
 *   6. Critical items inside a gated location must not require a beat ≤
 *      the location's gate (chicken-and-egg).
 *
 * Sizing-Refactor (R-Item adventure-sizing) added quantitative target floors
 * (beat-depth, minLocations, minChainHotspots, minUseCombos) so the wall-
 * clock playtime promised by hook.naturalSize is actually delivered. See
 * `BuildTargets` in ./sizing.ts.
 */
import type {
  AdventureSkeleton,
  AdventureLocation,
  AdventureItem,
  BeatCompletionTrigger,
  AdventureBeat,
  Interactable,
} from '@/shared/types/adventure.types';
import type { BuildTargets } from './sizing';
import { isCombatBeat } from './beatProgression';

// ============================================================================
// Public types
// ============================================================================

export type SkeletonDeadlock =
  | { kind: 'orphan-npc'; npcId: string }
  | { kind: 'unreachable-location'; locationId: string }
  | {
      kind: 'item-in-gated-location';
      itemId: string;
      itemBeat: number;
      locationId: string;
      locationGate: number;
    }
  | {
      kind: 'item-not-reachable-before-beat';
      itemId: string;
      beatId: number;
      placedAt: string;
    }
  | {
      kind: 'start-item-misplaced';
      itemId: string;
      placedAt: string;
    }
  | {
      kind: 'combat-opponent-missing';
      beatId: number;
      opponentNpcId: string;
    }
  | {
      /**
       * COMBAT beat whose opponent NPC lives in a location that is gated
       * above the COMBAT beat's id. The player can never reach the combat
       * arena, so the COMBAT trigger is unsatisfiable.
       *
       * 2026-05-20 discovery: validator only checked `combat-opponent-
       * missing` (NPC exists in npcs[]) — it never cross-checked the NPC's
       * placement gate against the COMBAT beat's own id. The walkthrough
       * engine flagged this as null but validateSkeleton accepted it, so
       * the build crashed with "validator/walkthrough drift" downstream.
       */
      kind: 'combat-opponent-unreachable';
      beatId: number;
      opponentNpcId: string;
      opponentLocation: string;
      locationGate: number;
    }
  | {
      kind: 'combat-required-item-not-prefindable';
      beatId: number;
      itemId: string;
    }
  | {
      kind: 'invalid-item-location';
      itemId: string;
      ref: string;
    }
  | {
      kind: 'trigger-unreachable';
      beatId: number;
      /**
       * Which build pass introduced the unreachable dependency — drives retry
       * routing. Post-split: `'actions'` is gone; items + interactables + self
       * are separate phases. The unreachable-dependency-detector inside
       * `triggerReachable` defaults to `'interactables'` for action-emitter
       * failures (most common case: missing knowledgeGained / npcStatusChange
       * event), which is the cheapest re-roll if the bug lives in the
       * action-emitting pass.
       */
      rootPhase: 'beats' | 'cast' | 'map' | 'interactables';
      reason: string;
    }
  | {
      /** Phase F.3 — flavor interactable carries useCombinations or dare. */
      kind: 'flavor-interactable-has-actions';
      interactableId: string;
    }
  | {
      /** Phase F.3 — easter-egg interactable has neither useCombinations nor dare. */
      kind: 'easter-egg-interactable-without-action';
      interactableId: string;
    }
  | {
      /**
       * Item with a display name that collides with an NPC's display name.
       * Typical cause: section-context-extract misclassified a sentient
       * entity ("Der Pfeifer" — sprechender Wasserkessel) as a passive item, and
       * build-actions duplicated it into items[] alongside the npcs[] entry.
       * Defense-in-depth against the prompt-level disambiguation regression.
       */
      kind: 'item-npc-name-collision';
      itemId: string;
      npcId: string;
      collidingName: string;
    }
  | {
      /**
       * Beat of type DISCOVERY/OBSTACLE/HELP/CLIMAX whose completion-trigger
       * forces fewer than 2 state-transitions. Prevents 1-click-beats that
       * deflate the wall-clock playtime. See sizing.ts + the build-beats
       * prompt for the contract.
       */
      kind: 'beat-too-shallow';
      beatId: number;
      /** Counted state-transitions in the trigger (lowest path for any-of). */
      depth: number;
    }
  | {
      kind: 'too-few-locations';
      have: number;
      need: number;
    }
  | {
      kind: 'too-few-chain-hotspots';
      have: number;
      need: number;
    }
  | {
      kind: 'too-few-use-combos';
      have: number;
      need: number;
    };

export interface SkeletonValidatorResult {
  solvable: boolean;
  deadlocks: SkeletonDeadlock[];
  /** Human-readable summary — first deadlock's message + count. Useful for error rows. */
  rationale: string;
}

// ============================================================================
// Main validator
// ============================================================================

export function validateSkeleton(
  skeleton: AdventureSkeleton,
  targets: BuildTargets,
): SkeletonValidatorResult {
  const deadlocks: SkeletonDeadlock[] = [];
  const beats = [...skeleton.beats].sort((a, b) => a.id - b.id);
  const locationIndex = new Map(skeleton.locations.map((l) => [l.id, l]));
  const npcLocationIndex = buildNpcLocationIndex(skeleton);
  const itemIndex = new Map(skeleton.items.map((i) => [i.id, i]));
  const npcIds = new Set(skeleton.npcs.map((n) => n.id));

  // --------------------------------------------------------------------------
  // 1. Orphan NPCs (Rule 5)
  // --------------------------------------------------------------------------
  for (const npc of skeleton.npcs) {
    if (!npcLocationIndex.has(npc.id)) {
      deadlocks.push({ kind: 'orphan-npc', npcId: npc.id });
    }
  }

  // --------------------------------------------------------------------------
  // 2. Reachability at max gate (Rule 2)
  // --------------------------------------------------------------------------
  const maxGate = beats.length > 0 ? beats[beats.length - 1].id : 1;
  const reachAtMax = reachableLocations(skeleton, maxGate);
  for (const loc of skeleton.locations) {
    if (!reachAtMax.has(loc.id)) {
      deadlocks.push({ kind: 'unreachable-location', locationId: loc.id });
    }
  }

  // --------------------------------------------------------------------------
  // 3. + 6. Critical items: reachable BEFORE their beat + gate sanity
  // --------------------------------------------------------------------------
  for (const item of skeleton.items) {
    if (item.purpose !== 'critical') continue;
    if (item.requiredForBeat === undefined) continue;

    const itemLocationId = resolveItemLocation(item, npcLocationIndex);
    if (!itemLocationId) {
      deadlocks.push({
        kind: 'invalid-item-location',
        itemId: item.id,
        ref: item.initialLocation,
      });
      continue;
    }

    const itemLocation = locationIndex.get(itemLocationId);
    if (!itemLocation) {
      deadlocks.push({
        kind: 'invalid-item-location',
        itemId: item.id,
        ref: itemLocationId,
      });
      continue;
    }

    const requiredBeat = item.requiredForBeat;

    // Special case: start-beat items must be at the start location.
    // (Either directly OR via an NPC at the start location — both resolve
    // to startLocationId via npcLocationIndex.)
    if (requiredBeat === skeleton.startBeatId) {
      if (itemLocationId !== skeleton.startLocationId) {
        deadlocks.push({
          kind: 'start-item-misplaced',
          itemId: item.id,
          placedAt: itemLocationId,
        });
      }
      continue;
    }

    // Rule 6: item must NOT be in a location whose gate is >= its beat
    // (chicken-and-egg: item is the key for the very beat that unlocks
    // its location).
    if (
      itemLocation.requiredBeatId !== undefined &&
      itemLocation.requiredBeatId >= requiredBeat
    ) {
      deadlocks.push({
        kind: 'item-in-gated-location',
        itemId: item.id,
        itemBeat: requiredBeat,
        locationId: itemLocationId,
        locationGate: itemLocation.requiredBeatId,
      });
      continue;
    }

    // Rule 1: must be reachable at currentBeat = requiredBeat - 1
    // (player needs to be able to grab it BEFORE the beat is active).
    const reach = reachableLocations(skeleton, requiredBeat - 1);
    if (!reach.has(itemLocationId)) {
      deadlocks.push({
        kind: 'item-not-reachable-before-beat',
        itemId: item.id,
        beatId: requiredBeat,
        placedAt: itemLocationId,
      });
    }
  }

  // --------------------------------------------------------------------------
  // 3b. Beat completion-triggers reachable from prior beats
  //
  // Every beat with a structured `completion` predicate must be reachable
  // via player actions before it is the current beat. We recursively walk
  // the trigger and for each primitive check that the player can plausibly
  // satisfy it given the skeleton's content + connection graph.
  // --------------------------------------------------------------------------
  for (const beat of beats) {
    if (!beat.completion) continue;
    const verdict = triggerReachable(beat.completion, beat, beats, skeleton);
    if (!verdict.ok) {
      deadlocks.push({
        kind: 'trigger-unreachable',
        beatId: beat.id,
        rootPhase: verdict.rootPhase,
        reason: verdict.reason,
      });
    }
  }

  // --------------------------------------------------------------------------
  // 4. Combat beats: opponent NPC must exist + opponent's location must be
  //    reachable BY this beat (not just by max-beat).
  //
  //    Subtle: rule 2 above only proves the location is reachable at MAX
  //    gate. A COMBAT at beat N with opponent in a location gated for
  //    beat M > N is the classic gated-opponent drift: validator passes
  //    (max-gate reachability holds), walkthrough returns null (the
  //    COMBAT can never become winnable). See 2026-05-20 SELF-CAPABLE
  //    pipeline failure dump.
  // --------------------------------------------------------------------------
  for (const beat of beats) {
    if (!isCombatBeat(beat)) continue;
    if (!npcIds.has(beat.opponentNpcId)) {
      deadlocks.push({
        kind: 'combat-opponent-missing',
        beatId: beat.id,
        opponentNpcId: beat.opponentNpcId,
      });
      continue; // can't usefully check location without an NPC
    }
    const opponentLocation = npcLocationIndex.get(beat.opponentNpcId);
    if (!opponentLocation) continue; // orphan-npc already flagged above
    const opponentLoc = locationIndex.get(opponentLocation);
    if (!opponentLoc) continue; // dangling — covered by other deadlocks
    if (
      opponentLoc.requiredBeatId !== undefined &&
      opponentLoc.requiredBeatId > beat.id
    ) {
      deadlocks.push({
        kind: 'combat-opponent-unreachable',
        beatId: beat.id,
        opponentNpcId: beat.opponentNpcId,
        opponentLocation,
        locationGate: opponentLoc.requiredBeatId,
      });
    }
  }

  // --------------------------------------------------------------------------
  // 5. Combat-beat requiredItems must exist + be reachable BEFORE the beat
  //    (Rule 4 — covers items not tagged by requiredForBeat themselves).
  // --------------------------------------------------------------------------
  for (const beat of beats) {
    if (!beat.requiredItems || beat.requiredItems.length === 0) continue;
    for (const itemId of beat.requiredItems) {
      const item = itemIndex.get(itemId);
      if (!item) {
        deadlocks.push({
          kind: 'combat-required-item-not-prefindable',
          beatId: beat.id,
          itemId,
        });
        continue;
      }
      const itemLocId = resolveItemLocation(item, npcLocationIndex);
      if (!itemLocId) continue; // already flagged above
      const reach = reachableLocations(skeleton, beat.id - 1);
      if (!reach.has(itemLocId)) {
        deadlocks.push({
          kind: 'combat-required-item-not-prefindable',
          beatId: beat.id,
          itemId,
        });
      }
    }
  }

  // --------------------------------------------------------------------------
  // 6b. Item / NPC display-name collision — defense against extract-section-
  //     context misclassifying sentient entities as items. If an item shares
  //     its display name with an NPC, the LLM (and the player) cannot tell
  //     them apart, and the item is almost certainly a duplicate of the NPC.
  // --------------------------------------------------------------------------
  {
    const npcNameIndex = new Map<string, string>(); // normalized name → npcId
    for (const npc of skeleton.npcs) {
      const name = normalizeDisplayName(npc.name?.de ?? npc.name?.en ?? '');
      if (name) npcNameIndex.set(name, npc.id);
    }
    for (const item of skeleton.items) {
      const itemName = normalizeDisplayName(item.name?.de ?? item.name?.en ?? '');
      if (!itemName) continue;
      const collidingNpcId = npcNameIndex.get(itemName);
      if (collidingNpcId) {
        deadlocks.push({
          kind: 'item-npc-name-collision',
          itemId: item.id,
          npcId: collidingNpcId,
          collidingName: item.name?.de ?? item.name?.en ?? '',
        });
      }
    }
  }

  // --------------------------------------------------------------------------
  // 7. Phase F.3 — purpose-tier shape constraints (flavor / easter-egg)
  // --------------------------------------------------------------------------
  for (const loc of skeleton.locations) {
    for (const ix of loc.interactables) {
      const hasAction =
        (ix.useCombinations && Object.keys(ix.useCombinations).length > 0) ||
        !!ix.dare;
      if (ix.tier === 'flavor' && hasAction) {
        deadlocks.push({
          kind: 'flavor-interactable-has-actions',
          interactableId: ix.id,
        });
      }
      if (ix.tier === 'easter-egg' && !hasAction) {
        deadlocks.push({
          kind: 'easter-egg-interactable-without-action',
          interactableId: ix.id,
        });
      }
    }
  }

  // --------------------------------------------------------------------------
  // 8. Beat-depth — protect against 1-click mid-beats. DISCOVERY / OBSTACLE /
  //    HELP / CLIMAX must force ≥2 state-transitions; HOOK + RESOLUTION + COMBAT
  //    are exempt (intro/outro and combat's dice loop drive playtime by itself).
  // --------------------------------------------------------------------------
  for (const beat of beats) {
    if (
      beat.type !== 'DISCOVERY' &&
      beat.type !== 'OBSTACLE' &&
      beat.type !== 'HELP' &&
      beat.type !== 'CLIMAX'
    ) {
      continue;
    }
    if (!beat.completion) continue;
    const depth = countTriggerDepth(beat.completion);
    if (depth < 2) {
      deadlocks.push({ kind: 'beat-too-shallow', beatId: beat.id, depth });
    }
  }

  // --------------------------------------------------------------------------
  // 9. Quantitative target floors — locations / chain-hotspots / use-combos.
  //    These guarantee the wall-clock playtime promised by hook.naturalSize.
  //
  //    Buffer strategy (2026-05-16): the prompt tells the LLM the FULL target
  //    (Design-Intent), but the validator accepts a 10% drift downward —
  //    `Math.floor(target * 0.9)`. Rationale: in practice the LLM lands at
  //    `target ± 2` on standard adventures (observed: 17 chain vs. floor 18),
  //    and a Pipeline-Reject on a 5% miss is worse for the user than a
  //    marginally shorter playtime (~30s less). Same loose-output-strict-
  //    display pattern as MINIGAME_CAP_HARD_MAX in skeletonPostProcessor.ts.
  //    `have` / `need` in the deadlock surface the BUFFERED need so error
  //    messages match the actual reject threshold.
  // --------------------------------------------------------------------------
  // Buffer rounds toward zero — so LAX_TARGETS (target=0) yields effective=0
  // and disables the check entirely. Real production targets ≥ 3 always
  // produce a meaningful floor (e.g. 3 → 2, 9 → 8, 18 → 16).
  const bufferedFloor = (target: number): number => Math.max(0, Math.floor(target * 0.9));

  const effectiveMinLocations = bufferedFloor(targets.minLocations);
  if (skeleton.locations.length < effectiveMinLocations) {
    deadlocks.push({
      kind: 'too-few-locations',
      have: skeleton.locations.length,
      need: effectiveMinLocations,
    });
  }

  const chainHotspotCount = skeleton.locations.reduce(
    (sum, loc) => sum + loc.interactables.filter((ix) => ix.tier === 'chain').length,
    0,
  );
  const effectiveMinChain = bufferedFloor(targets.minChainHotspots);
  if (chainHotspotCount < effectiveMinChain) {
    deadlocks.push({
      kind: 'too-few-chain-hotspots',
      have: chainHotspotCount,
      need: effectiveMinChain,
    });
  }

  // Adventure-wide useCombinations count = sum across all interactables +
  // playerSelf. Both are valid places for verkettungen.
  const useComboCount = skeleton.locations.reduce(
    (sum, loc) =>
      sum +
      loc.interactables.reduce(
        (s, ix) => s + (ix.useCombinations ? Object.keys(ix.useCombinations).length : 0),
        0,
      ),
    0,
  ) + (skeleton.playerSelf.useCombinations
    ? Object.keys(skeleton.playerSelf.useCombinations).length
    : 0);
  const effectiveMinUseCombos = bufferedFloor(targets.minUseCombos);
  if (useComboCount < effectiveMinUseCombos) {
    deadlocks.push({
      kind: 'too-few-use-combos',
      have: useComboCount,
      need: effectiveMinUseCombos,
    });
  }

  return {
    solvable: deadlocks.length === 0,
    deadlocks,
    rationale: buildRationale(deadlocks),
  };
}

/**
 * Counts the minimum number of player state-transitions required to satisfy
 * a beat-completion trigger. Used by the beat-too-shallow rule.
 *
 *   - has-item / has-knowledge / visited-location → counts the number of IDs
 *     (each ID is one state-transition the player must achieve).
 *   - npc-status / combat-won → 1 (single transition).
 *   - all-of → sum of sub-depths.
 *   - any-of → MIN over branches (the player only needs to walk the easiest
 *     path; that's the floor on tying depth to gameplay).
 */
function countTriggerDepth(trigger: BeatCompletionTrigger): number {
  switch (trigger.kind) {
    case 'has-item':
      return trigger.itemIds.length;
    case 'has-knowledge':
      return trigger.factIds.length;
    case 'visited-location':
      return trigger.locationIds.length;
    case 'npc-status':
    case 'combat-won':
      return 1;
    case 'all-of':
      if (trigger.triggers.length === 0) return 0;
      return trigger.triggers.reduce((s, t) => s + countTriggerDepth(t), 0);
    case 'any-of':
      if (trigger.triggers.length === 0) return 0;
      return Math.min(...trigger.triggers.map(countTriggerDepth));
  }
}

// ============================================================================
// Reachability — beat-gate-aware BFS from startLocationId
// ============================================================================

/**
 * Minimal location shape needed for BFS — accepts both AdventureLocation
 * (post-build) and BuildWorldOutput['locations'][number] (mid-build, before
 * actions pass enriches with npcIds/interactables). Lets build-actions reuse
 * the same reachability semantics the validator uses, so the prompt-side
 * "safe locations per beat" list never drifts from the validator's verdict.
 */
export interface ReachabilityGraph {
  locations: ReadonlyArray<{
    id: string;
    connectionIds: ReadonlyArray<string>;
    requiredBeatId?: number;
  }>;
  startLocationId: string;
}

/**
 * Set of location IDs reachable from `graph.startLocationId` via
 * `connectionIds`, considering only locations whose `requiredBeatId` is
 * undefined or `<= currentBeatId` (already unlocked).
 *
 * Bidirectional traversal: if location A lists B in its connectionIds,
 * B is reachable from A AND A is reachable from B — matches the engine's
 * mirror-edge behaviour in `assembleSkeleton`.
 *
 * Exported so:
 *   - `assembleSkeleton` re-uses it for its own hard reachability check
 *     at currentBeat = maxBeat,
 *   - `buildActionsPrompt` pre-computes safe-location lists per beat so the
 *     LLM cannot place critical items behind transitive gates.
 */
export function reachableLocations(
  graph: ReachabilityGraph,
  currentBeatId: number,
): Set<string> {
  const visited = new Set<string>();
  const locById = new Map(graph.locations.map((l) => [l.id, l]));

  const isOpen = (loc: ReachabilityGraph['locations'][number]): boolean =>
    loc.requiredBeatId === undefined || loc.requiredBeatId <= currentBeatId;

  const startLoc = locById.get(graph.startLocationId);
  if (!startLoc || !isOpen(startLoc)) return visited;

  const queue: string[] = [graph.startLocationId];
  while (queue.length > 0) {
    const id = queue.shift()!;
    if (visited.has(id)) continue;
    const loc = locById.get(id);
    if (!loc || !isOpen(loc)) continue;
    visited.add(id);

    for (const next of loc.connectionIds) {
      if (!visited.has(next)) queue.push(next);
    }
    // Reverse edge — symmetric traversal
    for (const other of graph.locations) {
      if (visited.has(other.id)) continue;
      if (other.connectionIds.includes(id) && isOpen(other)) {
        queue.push(other.id);
      }
    }
  }
  return visited;
}

// ============================================================================
// Helpers
// ============================================================================

/**
 * `item.initialLocation` can be a location ID directly, or `"npc:<npcId>"`.
 * In the latter case, look up which location currently hosts that NPC.
 *
 * Exported for reuse by `walkthroughEngine` (reverse-index builder).
 */
export function resolveItemLocation(
  item: AdventureItem,
  npcLocationIndex: Map<string, string>,
): string | null {
  const raw = item.initialLocation;
  if (raw.startsWith('npc:')) {
    const npcId = raw.slice(4);
    return npcLocationIndex.get(npcId) ?? null;
  }
  return raw;
}

/**
 * Map NPC.id → location.id where that NPC stands. If an NPC appears in
 * multiple locations (rare), we use the first occurrence.
 *
 * Exported for reuse by `walkthroughEngine` (reverse-index builder).
 */
export function buildNpcLocationIndex(skeleton: AdventureSkeleton): Map<string, string> {
  const m = new Map<string, string>();
  for (const loc of skeleton.locations) {
    for (const npcId of loc.npcIds) {
      if (!m.has(npcId)) m.set(npcId, loc.id);
    }
  }
  return m;
}

function buildRationale(deadlocks: SkeletonDeadlock[]): string {
  if (deadlocks.length === 0) return 'Skeleton is solvable.';
  const first = formatDeadlock(deadlocks[0]);
  return deadlocks.length === 1
    ? first
    : `${first} (and ${deadlocks.length - 1} more)`;
}

// ============================================================================
// Trigger reachability — proves a beat's completion-predicate can be satisfied
// ============================================================================

interface TriggerReachableOk { ok: true; }
interface TriggerReachableFail {
  ok: false;
  rootPhase: 'beats' | 'cast' | 'map' | 'interactables';
  reason: string;
}
type TriggerReachableResult = TriggerReachableOk | TriggerReachableFail;

/**
 * Can a player plausibly satisfy this trigger before the given beat is current?
 * Recursive. Returns the deepest root phase that would need to re-roll if
 * unreachable — used by `phaseForDeadlock` to route retries correctly.
 *
 * The reachability bound is "before this beat starts" = `beat.id - 1`.
 * `reachableLocations(skeleton, beat.id - 1)` gives the set of locations
 * the player can actually walk to by then.
 */
export function triggerReachable(
  trigger: BeatCompletionTrigger,
  beat: AdventureBeat,
  beats: AdventureBeat[],
  skeleton: AdventureSkeleton,
): TriggerReachableResult {
  // The trigger fires WHILE the beat is active (currentBeatId == beat.id),
  // so the player has the whole beat to satisfy it. Reachability bound is
  // therefore `beat.id` — every location with requiredBeatId <= beat.id is
  // open. Stricter "before-beat" semantics are handled by the separate
  // `item-in-gated-location` deadlock for the soft-lock case where an item
  // for beat N lives in a location with gate ≥ N (chicken-and-egg).
  const reachBound = beat.id;
  const reach = reachableLocations(skeleton, reachBound);

  const itemIndex = new Map(skeleton.items.map((i) => [i.id, i]));
  const npcLocationIndex = buildNpcLocationIndexExternal(skeleton);

  switch (trigger.kind) {
    case 'has-item': {
      for (const id of trigger.itemIds) {
        const item = itemIndex.get(id);
        if (!item) {
          return { ok: false, rootPhase: 'interactables', reason: `item ${id} not in skeleton` };
        }
        const loc = resolveItemLocationId(item, npcLocationIndex);
        if (!loc) {
          return { ok: false, rootPhase: 'interactables', reason: `item ${id} has invalid initialLocation` };
        }
        if (!reach.has(loc)) {
          return {
            ok: false,
            rootPhase: 'interactables',
            reason: `item ${id} (at ${loc}) is not reachable before beat ${beat.id}`,
          };
        }
      }
      return { ok: true };
    }

    case 'has-knowledge': {
      for (const factId of trigger.factIds) {
        if (!knowledgeReachable(factId, reach, skeleton)) {
          return {
            ok: false,
            rootPhase: 'interactables',
            reason: `factId ${factId} is not emitted by any reachable action before beat ${beat.id}`,
          };
        }
      }
      return { ok: true };
    }

    case 'visited-location': {
      for (const id of trigger.locationIds) {
        if (!reach.has(id)) {
          return {
            ok: false,
            // Map pass owns location connectivity + beat-gates; that's the
            // phase that would need re-rolling to make this location
            // reachable in time.
            rootPhase: 'map',
            reason: `location ${id} is not reachable before beat ${beat.id}`,
          };
        }
      }
      return { ok: true };
    }

    case 'npc-status': {
      // Either an interactable's action emits the matching npcStatusChange,
      // OR a prior COMBAT beat with opponentNpcId=target sets it to 'defeated'.
      if (trigger.status === 'defeated') {
        const combat = beats.find(
          (b) =>
            b.id < beat.id &&
            isCombatBeat(b) &&
            b.opponentNpcId === trigger.npcId,
        );
        if (combat) return { ok: true };
      }
      if (npcStatusReachable(trigger.npcId, trigger.status, reach, skeleton)) {
        return { ok: true };
      }
      return {
        ok: false,
        rootPhase: 'interactables',
        reason: `no reachable action sets NPC ${trigger.npcId} to ${trigger.status} before beat ${beat.id}`,
      };
    }

    case 'combat-won': {
      const combat = beats.find(
        (b) => isCombatBeat(b) && b.opponentNpcId === trigger.opponentNpcId,
      );
      if (!combat) {
        return {
          ok: false,
          rootPhase: 'beats',
          reason: `no COMBAT beat with opponentNpcId=${trigger.opponentNpcId}`,
        };
      }
      if (combat.id > beat.id) {
        return {
          ok: false,
          rootPhase: 'beats',
          reason: `COMBAT beat for ${trigger.opponentNpcId} (id=${combat.id}) comes after target beat ${beat.id}`,
        };
      }
      return { ok: true };
    }

    case 'all-of': {
      // Every sub-trigger must hold; first failure short-circuits.
      // Vacuous-true on empty.
      for (const sub of trigger.triggers) {
        const r = triggerReachable(sub, beat, beats, skeleton);
        if (!r.ok) return r;
      }
      return { ok: true };
    }

    case 'any-of': {
      // At least one sub-trigger must hold. If all fail, surface the deepest
      // root-phase failure (so retry routing picks the biggest necessary scope).
      if (trigger.triggers.length === 0) {
        return {
          ok: false,
          rootPhase: 'beats',
          reason: 'any-of with empty triggers list is unsatisfiable',
        };
      }
      const failures: TriggerReachableFail[] = [];
      for (const sub of trigger.triggers) {
        const r = triggerReachable(sub, beat, beats, skeleton);
        if (r.ok) return { ok: true };
        failures.push(r);
      }
      // Pick the deepest root phase among failures (beats > cast > map > actions)
      const deepest = failures.find((f) => f.rootPhase === 'beats')
        ?? failures.find((f) => f.rootPhase === 'cast')
        ?? failures.find((f) => f.rootPhase === 'map')
        ?? failures[0];
      return {
        ok: false,
        rootPhase: deepest.rootPhase,
        reason: `all any-of branches unreachable: ${failures.map((f) => f.reason).join('; ')}`,
      };
    }
  }
}

/** True if some action in a reachable location OR playerSelf emits a `knowledgeGained` event with this factId. */
function knowledgeReachable(
  factId: string,
  reachableLocs: Set<string>,
  skeleton: AdventureSkeleton,
): boolean {
  for (const loc of skeleton.locations) {
    if (!reachableLocs.has(loc.id)) continue;
    for (const ix of loc.interactables) {
      if (interactableEmitsKnowledge(ix, factId)) return true;
    }
  }
  // playerSelf is always reachable; check its synthetic event lists.
  for (const events of collectPlayerSelfEventLists(skeleton.playerSelf)) {
    for (const e of events) {
      const evt = e as { type?: string; factId?: string };
      if (evt?.type === 'knowledgeGained' && evt.factId === factId) return true;
    }
  }
  return false;
}

/**
 * True if the NPC can reach the requested status by the time the trigger
 * is evaluated. Two paths satisfy this:
 *   1. The NPC's initialStatus already matches (no action needed — the
 *      trigger is trivially true from turn 0). This previously failed
 *      validation: a hook like "hund_schorsch must be friendly" combined
 *      with build-world setting initialStatus='friendly' caused a false
 *      trigger-unreachable deadlock (observed 2026-05-13 in the live-LLM
 *      SELF-CAPABLE test).
 *   2. An interactable in a reachable location emits a matching
 *      npcStatusChange event.
 */
function npcStatusReachable(
  npcId: string,
  status: string,
  reachableLocs: Set<string>,
  skeleton: AdventureSkeleton,
): boolean {
  const npc = skeleton.npcs.find((n) => n.id === npcId);
  if (npc && npc.initialStatus === status) return true;
  for (const loc of skeleton.locations) {
    if (!reachableLocs.has(loc.id)) continue;
    for (const ix of loc.interactables) {
      if (interactableEmitsNpcStatus(ix, npcId, status)) return true;
    }
  }
  // playerSelf-actions can also emit npcStatusChange (e.g. talkSeed
  // revealsKnowledge that flips an NPC, or useCombination on a knowledge
  // key). Self is always reachable to the player, so any such emit counts.
  for (const events of collectPlayerSelfEventLists(skeleton.playerSelf)) {
    for (const e of events) {
      const evt = e as { type?: string; npcId?: string; status?: string };
      if (evt?.type === 'npcStatusChange' && evt.npcId === npcId && evt.status === status) {
        return true;
      }
    }
  }
  return false;
}

function interactableEmitsKnowledge(ix: Interactable, factId: string): boolean {
  const eventLists: unknown[][] = collectInteractableEventLists(ix);
  for (const events of eventLists) {
    for (const e of events) {
      const evt = e as { type?: string; factId?: string };
      if (evt?.type === 'knowledgeGained' && evt.factId === factId) return true;
    }
  }
  return false;
}

function interactableEmitsNpcStatus(ix: Interactable, npcId: string, status: string): boolean {
  const eventLists = collectInteractableEventLists(ix);
  for (const events of eventLists) {
    for (const e of events) {
      const evt = e as { type?: string; npcId?: string; status?: string };
      if (evt?.type === 'npcStatusChange' && evt.npcId === npcId && evt.status === status) {
        return true;
      }
    }
  }
  return false;
}

/** Flatten all event-arrays an Interactable can emit (useCombinations + dare branches). */
function collectInteractableEventLists(ix: Interactable): unknown[][] {
  const lists: unknown[][] = [];
  if (ix.useCombinations) {
    for (const outcome of Object.values(ix.useCombinations)) {
      lists.push(outcome.events as unknown[]);
    }
  }
  if (ix.dare) {
    lists.push(ix.dare.onSuccess.events as unknown[]);
    lists.push(ix.dare.onPartial.events as unknown[]);
    lists.push(ix.dare.onFail.events as unknown[]);
  }
  return lists;
}

/**
 * Flatten event-arrays emitted by playerSelf actions (talkSeeds via
 * revealsKnowledge synth, dares via branches, useCombinations via outcome).
 * Used by reachability checks because self-actions are always available
 * to the player and can satisfy npc-status / has-knowledge triggers.
 */
function collectPlayerSelfEventLists(
  playerSelf: AdventureSkeleton['playerSelf'],
): unknown[][] {
  const lists: unknown[][] = [];
  if (playerSelf.talkSeeds) {
    for (const seed of playerSelf.talkSeeds) {
      if (seed.revealsKnowledge) {
        // talkSeeds.revealsKnowledge is semantically a knowledgeGained
        // event; synthesise that shape so the same scanner works.
        lists.push([
          {
            type: 'knowledgeGained',
            factId: seed.revealsKnowledge.id,
            summary: seed.revealsKnowledge.summary,
          },
        ]);
      }
    }
  }
  if (playerSelf.dares) {
    for (const dare of playerSelf.dares) {
      lists.push(dare.onSuccess.events as unknown[]);
      lists.push(dare.onPartial.events as unknown[]);
      lists.push(dare.onFail.events as unknown[]);
    }
  }
  if (playerSelf.useCombinations) {
    for (const outcome of Object.values(playerSelf.useCombinations)) {
      lists.push(outcome.events as unknown[]);
    }
  }
  return lists;
}

function resolveItemLocationId(
  item: AdventureItem,
  npcLocationIndex: Map<string, string>,
): string | null {
  if (item.initialLocation.startsWith('npc:')) {
    return npcLocationIndex.get(item.initialLocation.slice(4)) ?? null;
  }
  return item.initialLocation;
}

function buildNpcLocationIndexExternal(skeleton: AdventureSkeleton): Map<string, string> {
  const m = new Map<string, string>();
  for (const loc of skeleton.locations) {
    for (const npcId of loc.npcIds) {
      if (!m.has(npcId)) m.set(npcId, loc.id);
    }
  }
  return m;
}

// ============================================================================
// Phase classification — guides Pipeline retry strategy
// ============================================================================

export type BuildPhase = 'beats' | 'cast' | 'map' | 'items' | 'interactables' | 'dares' | 'self';

/**
 * Which build pass first produces the data that caused this deadlock?
 *
 * Phase ordering (deepest → shallowest in retry-routing):
 *   beats > cast > map > items > interactables > dares > self
 *
 * 2026-05-17 split: `dares` inserted between `interactables` and `self`. DARE
 * generation is now a focused follow-up pass; deadlocks rooted in DARE-content
 * (flavor-tier targeting, DARE-event-emit mismatches) route here so only Pass
 * B re-rolls without dragging items + interactables along.
 *
 *   - beats        → re-roll beats + cast + map + items + interactables + dares + self
 *   - cast         → re-roll cast + map + items + interactables + dares + self
 *   - map          → re-roll map + items + interactables + dares + self
 *   - items        → re-roll items + interactables + dares + self
 *   - interactables→ re-roll interactables + dares + self (Pass-A bugs)
 *   - dares        → re-roll dares + self (Pass-B bugs — small, cheap retry)
 *   - self         → re-roll self only (rare — not currently triggered)
 *
 * Without this classification, an items-only retry can spin forever on a
 * beats-phase bug (e.g. a COMBAT beat missing opponentNpcId).
 */
export function phaseForDeadlock(d: SkeletonDeadlock): BuildPhase {
  switch (d.kind) {
    case 'combat-opponent-missing':
      // Beats pass invented an opponentNpcId; downstream passes have no
      // chance to satisfy it.
      return 'beats';
    case 'combat-opponent-unreachable':
      // The opponent NPC exists, but the location it was placed in is gated
      // above the combat beat. Both NPC placement (npcPlacements) and the
      // location's requiredBeatId are owned by the build-map pass — re-roll
      // there gives the LLM a chance to either move the opponent or drop
      // the gate.
      return 'map';
    case 'orphan-npc':
      // Map pass owns NPC placement (npcPlacements Record).
      return 'map';
    case 'unreachable-location':
      // Map pass owns location connection graph.
      return 'map';
    case 'item-in-gated-location':
    case 'item-not-reachable-before-beat':
    case 'start-item-misplaced':
    case 'combat-required-item-not-prefindable':
    case 'invalid-item-location':
    case 'item-npc-name-collision':
      // Items pass owns each item's identity + initialLocation. Re-roll there
      // (interactables + self follow because they reference items).
      return 'items';
    case 'flavor-interactable-has-actions':
      // 2026-05-17 split: a flavor hotspot with actions can only come from
      // Pass B targeting a flavor-tier hotspot (Pass A never emits dare).
      // Routing to `'dares'` re-rolls Pass B only.
      return 'dares';
    case 'easter-egg-interactable-without-action':
      // Easter-egg without ANY action (no useCombinations AND no dare) is a
      // Pass-A oversight — Pass A produces useCombinations, so the missing
      // action lives there. Stays `interactables`.
      return 'interactables';
    case 'trigger-unreachable':
      // The trigger itself carries its root phase — beats invented the
      // structure (combat-won/any-of fallback), cast/map placed the NPCs/
      // locations, interactables placed the emit-events.
      return d.rootPhase;
    case 'beat-too-shallow':
      // Beats pass invented the completion-trigger shape — re-roll there.
      return 'beats';
    case 'too-few-locations':
      // Map pass produces the location list.
      return 'map';
    case 'too-few-chain-hotspots':
    case 'too-few-use-combos':
      // Interactables pass invents interactables + their useCombinations.
      return 'interactables';
  }
}

/**
 * The earliest pass that must be re-rolled to potentially fix the verdict.
 * Ordering: beats > cast > map > items > interactables > dares > self.
 * The orchestrator re-rolls from the deepest reported phase forward.
 */
export function deepestPhaseToRetry(deadlocks: SkeletonDeadlock[]): BuildPhase {
  const phases = deadlocks.map(phaseForDeadlock);
  if (phases.includes('beats')) return 'beats';
  if (phases.includes('cast')) return 'cast';
  if (phases.includes('map')) return 'map';
  if (phases.includes('items')) return 'items';
  if (phases.includes('interactables')) return 'interactables';
  if (phases.includes('dares')) return 'dares';
  return 'self';
}

// ============================================================================
// Deadlock formatting (human-readable)
// ============================================================================

function formatDeadlock(d: SkeletonDeadlock): string {
  switch (d.kind) {
    case 'orphan-npc':
      return `NPC ${d.npcId} is not placed in any location.`;
    case 'unreachable-location':
      return `Location ${d.locationId} is not reachable from the start.`;
    case 'item-in-gated-location':
      return `Item ${d.itemId} (needed for beat ${d.itemBeat}) lives in location ${d.locationId} which only opens at beat ${d.locationGate}.`;
    case 'item-not-reachable-before-beat':
      return `Item ${d.itemId} is at ${d.placedAt}, which is not reachable before beat ${d.beatId}.`;
    case 'start-item-misplaced':
      return `Item ${d.itemId} is required for the start-beat but placed at ${d.placedAt} instead of the start location.`;
    case 'combat-opponent-missing':
      return `Combat beat ${d.beatId} references opponent NPC ${d.opponentNpcId} which is not defined in npcs[].`;
    case 'combat-opponent-unreachable':
      return `Combat beat ${d.beatId} opponent ${d.opponentNpcId} lives in location ${d.opponentLocation} (gate=beat ${d.locationGate} > combat beat ${d.beatId}) — arena unreachable.`;
    case 'combat-required-item-not-prefindable':
      return `Combat beat ${d.beatId} requires item ${d.itemId} which cannot be found in any prior beat.`;
    case 'invalid-item-location':
      return `Item ${d.itemId} has invalid initialLocation reference: ${d.ref}.`;
    case 'trigger-unreachable':
      return `Beat ${d.beatId} completion trigger is unreachable (${d.rootPhase}-phase): ${d.reason}`;
    case 'flavor-interactable-has-actions':
      return `Flavor interactable ${d.interactableId} must not carry useCombinations or dare.`;
    case 'easter-egg-interactable-without-action':
      return `Easter-egg interactable ${d.interactableId} needs at least one useCombinations entry or a dare.`;
    case 'item-npc-name-collision':
      return `Item ${d.itemId} shares display name "${d.collidingName}" with NPC ${d.npcId} — the item is almost certainly a duplicate of the NPC (e.g. a sentient entity miscast as a passive object).`;
    case 'beat-too-shallow':
      return `Beat ${d.beatId} completion-trigger has depth ${d.depth}; mid-beats need ≥2 state-transitions to avoid 1-click resolutions.`;
    case 'too-few-locations':
      return `Skeleton has ${d.have} locations, need ≥${d.need} for the target playtime.`;
    case 'too-few-chain-hotspots':
      return `Skeleton has ${d.have} chain-tier interactables, need ≥${d.need} for the target playtime.`;
    case 'too-few-use-combos':
      return `Skeleton has ${d.have} useCombinations entries, need ≥${d.need} for the target playtime.`;
  }
}

/**
 * Lowercase, trim, collapse whitespace, strip leading/trailing punctuation.
 * Used to detect item / NPC display-name collisions case-insensitively
 * regardless of trailing parentheticals like "Der Pfeifer (Wasserkessel)".
 */
function normalizeDisplayName(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return '';
  // Strip a trailing parenthetical hint like " (kessel)" so collisions are
  // detected when the LLM adds a category hint to the item name.
  const withoutParen = trimmed.replace(/\s*\([^)]*\)\s*$/, '').trim();
  return withoutParen.replace(/\s+/g, ' ');
}
